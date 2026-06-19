import { useEffect, useRef, useState } from 'react';
import { gridToRgba, PreviewGrid } from '../lego/preview';

function drawGrid(canvas: HTMLCanvasElement | null, ids: Int32Array, cols: number, rows: number) {
  if (!canvas) return;
  const { width, height, data } = gridToRgba(ids, cols, rows);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const imgData = ctx.createImageData(width, height);
  imgData.data.set(data);
  ctx.putImageData(imgData, 0, 0);
}

/**
 * 2D "viewing-angle" preview: reconstructs the full square images as seen
 * from the left (image A) and right (image B) viewpoints, and crossfades
 * between them with a slider (0 = left/A, 100 = right/B). Hovering also
 * updates the slider.
 */
export function Preview2D({ grid }: { grid: PreviewGrid }) {
  const leftRef = useRef<HTMLCanvasElement>(null);
  const rightRef = useRef<HTMLCanvasElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0); // 0 = left (A), 100 = right (B)

  useEffect(() => {
    drawGrid(leftRef.current, grid.idsA, grid.cols, grid.rows);
    drawGrid(rightRef.current, grid.idsB, grid.cols, grid.rows);
  }, [grid]);

  const updateFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    setT(Math.min(100, Math.max(0, Math.round(ratio * 100))));
  };

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div
        ref={trackRef}
        onPointerMove={updateFromPointer}
        onPointerDown={updateFromPointer}
        style={{ position: 'relative', flex: '1 1 auto', minHeight: 0, aspectRatio: '1 / 1', margin: '0 auto', cursor: 'ew-resize', borderRadius: 4, overflow: 'hidden' }}
      >
        <canvas ref={leftRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', imageRendering: 'pixelated', opacity: 1 - t / 100 }} />
        <canvas ref={rightRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', imageRendering: 'pixelated', opacity: t / 100 }} />
        <div style={{
          position: 'absolute', top: 0, bottom: 0, left: `${t}%`, width: 2,
          background: '#f0c040', transform: 'translateX(-1px)', pointerEvents: 'none',
          boxShadow: '0 0 6px rgba(240,192,64,0.8)',
        }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 4px 0' }}>
        <span style={{ fontSize: 11, color: '#888' }}>左視点 (A)</span>
        <input type="range" min={0} max={100} value={t}
          onChange={e => setT(Number(e.target.value))}
          style={{ accentColor: '#f0c040', flex: 1 }} />
        <span style={{ fontSize: 11, color: '#888' }}>右視点 (B)</span>
      </div>
    </div>
  );
}
