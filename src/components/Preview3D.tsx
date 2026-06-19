import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getColor } from '../lego/legoColors';
import { PreviewGrid } from '../lego/preview';

// Slope tilt angle, matching the 30° slope of part 54200 used in the LDR
// output. A's slope normal points toward -X ("left"), B's toward +X
// ("right") — same convention as LENTICULAR_SIGN_A/B in lenticular.ts.
const TILT = THREE.MathUtils.degToRad(30);

/**
 * 3D preview of the lenticular placement: each cell is approximated as a
 * single plane tilted ±30° about Y (instead of the real 54200 slope mesh),
 * laid out side-by-side exactly like the LDR grid. All A-cells and all
 * B-cells are each drawn with one InstancedMesh (2 draw calls total),
 * regardless of grid size.
 */
export function Preview3D({ grid }: { grid: PreviewGrid }) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const width = mount.clientWidth || 1;
    const height = mount.clientHeight || 1;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d0d1a);

    const gridWidth = grid.cols * 2;
    const gridHeight = grid.rows;
    const span = Math.max(gridWidth, gridHeight);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, span * 20);
    camera.position.set(0, 0, span * 1.3);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0, 0);
    controls.minDistance = span * 0.4;
    controls.maxDistance = span * 4;
    controls.update();

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.0);
    key.position.set(-1.5, 2, 3);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.4);
    fill.position.set(1.5, -1, 2);
    scene.add(fill);

    const planeGeo = new THREE.PlaneGeometry(0.94, 0.94);
    const count = grid.cols * grid.rows;
    const meshA = new THREE.InstancedMesh(planeGeo, new THREE.MeshStandardMaterial({ side: THREE.FrontSide }), count);
    const meshB = new THREE.InstancedMesh(planeGeo, new THREE.MeshStandardMaterial({ side: THREE.FrontSide }), count);

    const m = new THREE.Matrix4();
    const rotA = new THREE.Matrix4().makeRotationY(-TILT); // slope normal -> -X ("left")
    const rotB = new THREE.Matrix4().makeRotationY(TILT);  // slope normal -> +X ("right")
    const col = new THREE.Color();

    let i = 0;
    for (let r = 0; r < grid.rows; r++) {
      const y = (grid.rows - 1) / 2 - r;
      for (let c = 0; c < grid.cols; c++) {
        const xA = (c * 2) - (gridWidth - 1) / 2;
        const xB = (c * 2 + 1) - (gridWidth - 1) / 2;

        m.copy(rotA); m.setPosition(xA, y, 0);
        meshA.setMatrixAt(i, m);
        const ca = getColor(grid.idsA[r * grid.cols + c]);
        col.setRGB(ca.r / 255, ca.g / 255, ca.b / 255);
        meshA.setColorAt(i, col);

        m.copy(rotB); m.setPosition(xB, y, 0);
        meshB.setMatrixAt(i, m);
        const cb = getColor(grid.idsB[r * grid.cols + c]);
        col.setRGB(cb.r / 255, cb.g / 255, cb.b / 255);
        meshB.setColorAt(i, col);

        i++;
      }
    }
    meshA.instanceMatrix.needsUpdate = true;
    meshB.instanceMatrix.needsUpdate = true;
    if (meshA.instanceColor) meshA.instanceColor.needsUpdate = true;
    if (meshB.instanceColor) meshB.instanceColor.needsUpdate = true;
    scene.add(meshA, meshB);

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth || 1, h = mount.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      planeGeo.dispose();
      meshA.material.dispose();
      meshB.material.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, [grid]);

  return <div ref={mountRef} style={{ width: '100%', height: '100%' }} />;
}
