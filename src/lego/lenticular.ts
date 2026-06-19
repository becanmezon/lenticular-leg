import { getColor, OPAQUE_COLOR_IDS } from './legoColors';

// ── Internal helpers ──────────────────────────────────────────────────────────

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function adjustRgb(
  r: number, g: number, b: number,
  brightness: number, gamma: number,
): [number, number, number] {
  let nr = clamp255(r + brightness);
  let ng = clamp255(g + brightness);
  let nb = clamp255(b + brightness);
  if (gamma !== 1.0) {
    nr = clamp255(Math.pow(nr / 255, gamma) * 255);
    ng = clamp255(Math.pow(ng / 255, gamma) * 255);
    nb = clamp255(Math.pow(nb / 255, gamma) * 255);
  }
  return [nr, ng, nb];
}

function nearestColor(r: number, g: number, b: number, palette: ReadonlySet<number>): number {
  let bestId = 0, bestDist = Infinity;
  for (const id of palette) {
    const c = getColor(id);
    const d = (r - c.r) ** 2 + (g - c.g) ** 2 + (b - c.b) ** 2;
    if (d < bestDist) { bestDist = d; bestId = id; }
  }
  return bestId;
}

// ── Lenticular-mode geometry constants (adjust here when calibrating in LDView) ──
// 54200 ("Slope Brick 31 1×1×0.667") is a wedge, not a flat tile: in its
// identity orientation it sits flat on the table (footprint y=0, rising to
// y≈-10.6 LDU), with its sloped face's outward normal pointing up (-Y) and
// toward -Z. Rotating ±90° about the Y axis swaps the X/Z axes while keeping
// the part flat on the table, turning that normal to point up and toward
// ∓X — i.e. sideways, toward a viewer standing to the left (-X) or right
// (+X).
// LENTICULAR_SIGN_A/B pick which way each column's slope faces (differing by
// 180° about Y); if left/right appear swapped (or the image is mirrored) in
// LDView, flip these two signs (and/or the matrices in lenticularRot) — this
// is the single place to edit.
const LENTICULAR_SIGN_A: 1 | -1 = 1;   // slope normal → -X ("left")
const LENTICULAR_SIGN_B: 1 | -1 = -1;  // slope normal → +X ("right")

/** LDraw rotation matrix (row-major a b c d e f g h i) for a ±90° turn about Y. */
function lenticularRot(sign: 1 | -1): string {
  // +90° about Y: [[0,0,1],[0,1,0],[-1,0,0]]  (slope normal → -X, "left")
  // -90° about Y: [[0,0,-1],[0,1,0],[1,0,0]]  (slope normal → +X, "right")
  return sign > 0 ? '0 0 1 0 1 0 -1 0 0' : '0 0 -1 0 1 0 1 0 0';
}

// ── Quantization ─────────────────────────────────────────────────────────────

interface QuantizeOptions {
  dither: boolean;
  brightness: number;
  gamma: number;
  minColorPct: number;
  maxColors: number;
}

interface QuantizeResult {
  colorIds: Int32Array;
  colorCountBefore: number;
  colorCountAfter: number;
  culledCells: number;
}

/**
 * Apply brightness/gamma adjustment, then quantize each pixel to a LEGO color
 * (opaque palette only, with optional Floyd–Steinberg dithering), then cull
 * rare colors per minColorPct/maxColors.
 */
function quantizeImage(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  opts: QuantizeOptions,
): QuantizeResult {
  const { dither, brightness, gamma, minColorPct, maxColors } = opts;
  const n = width * height;

  // Pre-pass: apply brightness/gamma to all pixels → adjusted float buffer
  const adjR = new Float32Array(n);
  const adjG = new Float32Array(n);
  const adjB = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = adjustRgb(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], brightness, gamma);
    adjR[i] = r; adjG[i] = g; adjB[i] = b;
  }

  // Quantize (with optional Floyd–Steinberg dithering)
  const colorIds = new Int32Array(n);
  const errR = dither ? new Float32Array(n) : null;
  const errG = dither ? new Float32Array(n) : null;
  const errB = dither ? new Float32Array(n) : null;

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const i = row * width + col;
      let r = adjR[i], g = adjG[i], b = adjB[i];
      if (dither) {
        r = clamp255(r + errR![i]);
        g = clamp255(g + errG![i]);
        b = clamp255(b + errB![i]);
      }

      const colorId = nearestColor(r, g, b, OPAQUE_COLOR_IDS);
      colorIds[i] = colorId;

      if (dither) {
        const lc = getColor(colorId);
        const er = r - lc.r, eg = g - lc.g, eb = b - lc.b;
        // Distribute error (Floyd–Steinberg coefficients)
        if (col + 1 < width) {
          errR![i + 1]                           += er * 7 / 16;
          errG![i + 1]                           += eg * 7 / 16;
          errB![i + 1]                           += eb * 7 / 16;
        }
        if (row + 1 < height) {
          const base = (row + 1) * width + col;
          if (col > 0) {
            errR![base - 1] += er * 3 / 16;
            errG![base - 1] += eg * 3 / 16;
            errB![base - 1] += eb * 3 / 16;
          }
          errR![base]     += er * 5 / 16;
          errG![base]     += eg * 5 / 16;
          errB![base]     += eb * 5 / 16;
          if (col + 1 < width) {
            errR![base + 1] += er * 1 / 16;
            errG![base + 1] += eg * 1 / 16;
            errB![base + 1] += eb * 1 / 16;
          }
        }
      }
    }
  }

  // Count color frequencies
  const freq = new Map<number, number>();
  for (let i = 0; i < n; i++) freq.set(colorIds[i], (freq.get(colorIds[i]) ?? 0) + 1);
  const colorCountBefore = freq.size;
  let culledCells = 0;

  // Step B: rare-color cull
  let surviving = new Set(freq.keys());
  if (minColorPct > 0) {
    const minCount = n * (minColorPct / 100);
    const newSurviving = new Set<number>();
    for (const [id, count] of freq) { if (count >= minCount) newSurviving.add(id); }
    if (newSurviving.size < surviving.size) {
      surviving = newSurviving;
      for (let i = 0; i < n; i++) {
        if (!surviving.has(colorIds[i])) {
          colorIds[i] = nearestColor(
            getColor(colorIds[i]).r, getColor(colorIds[i]).g, getColor(colorIds[i]).b,
            surviving,
          );
          culledCells++;
        }
      }
      // Rebuild freq after reassignment
      freq.clear();
      for (let i = 0; i < n; i++) freq.set(colorIds[i], (freq.get(colorIds[i]) ?? 0) + 1);
    }
  }

  // Step C: palette limit
  if (maxColors > 0 && freq.size > maxColors) {
    const topIds = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxColors).map(([id]) => id);
    surviving = new Set(topIds);
    for (let i = 0; i < n; i++) {
      if (!surviving.has(colorIds[i])) {
        colorIds[i] = nearestColor(
          getColor(colorIds[i]).r, getColor(colorIds[i]).g, getColor(colorIds[i]).b,
          surviving,
        );
        culledCells++;
      }
    }
  }

  const colorCountAfter = new Set(colorIds).size;

  return { colorIds, colorCountBefore, colorCountAfter, culledCells };
}

// ── Lenticular (two-image) mode ─────────────────────────────────────────────

export interface LenticularOptions {
  /** Floyd–Steinberg error diffusion dithering (default true). */
  dither?: boolean;
  /** Additive brightness offset before quantization (default 0). */
  brightness?: number;
  /** Gamma power before quantization (default 1.0). */
  gamma?: number;
  /** Cull colors below this % of total cells (default 0.5). */
  minColorPct?: number;
  /** Keep top N colors; 0 = unlimited (default 0). */
  maxColors?: number;
  /** Title string written into the LDR header (default 'lenticular'). */
  title?: string;
}

export interface LenticularCell {
  /** Output column index. Even = image A, odd = image B. gridWidth = 2 × per-image width. */
  col: number;
  row: number;
  colorId: number;
  /** Which source image this tile shows. */
  source: 'A' | 'B';
}

export interface LenticularResult {
  ldr: string;
  cells: LenticularCell[];
  /**
   * = per-image width × 2 (A and B columns interleaved). The caller is
   * expected to pass each source image already squished to half the desired
   * overall grid width, so gridWidth ≈ the originally-requested target width
   * (not 2× it).
   */
  gridWidth: number;
  /** = input height (both images share the same row count). */
  gridHeight: number;
  stats: {
    colorCountBeforeA: number;
    colorCountAfterA: number;
    culledCellsA: number;
    colorCountBeforeB: number;
    colorCountAfterB: number;
    culledCellsB: number;
    /** Total tile count (= gridWidth × gridHeight, all 54200). */
    partCount: number;
    /** Output columns sourced from image A (= per-image width). */
    colsA: number;
    /** Output columns sourced from image B (= per-image width). */
    colsB: number;
  };
}

function lenticularToLdr(cells: LenticularCell[], title: string): string {
  const lines = [
    `0 ${title}`,
    '0 Name: lenticular.ldr',
    '0 Author: Lenticular LEGO Art',
    '0 !LDRAW_ORG Unofficial_Part',
    '0 !LICENSE Redistributable under CCAL version 2.0 : see CAreadme.txt',
    '',
  ];
  // Floor mode (XZ plane, y=0), uniform 20 LDU step. A columns (even) get the
  // 54200 slope rotated via lenticularRot(LENTICULAR_SIGN_A) (slope facing
  // left), B columns (odd) via lenticularRot(LENTICULAR_SIGN_B) (slope facing
  // right) — see constants above.
  for (const c of cells) {
    const x = c.col * 20;
    const z = c.row * 20;
    const rot = lenticularRot(c.source === 'A' ? LENTICULAR_SIGN_A : LENTICULAR_SIGN_B);
    lines.push(`1 ${c.colorId} ${x} 0 ${z} ${rot} 54200.dat`);
  }
  lines.push('0 NOFILE');
  return lines.join('\n');
}

/**
 * Convert a pair of pre-resized RGBA image buffers (same width & height) into
 * a two-image lenticular mosaic: output columns alternate A, B, A, B, … using
 * 54200 slope bricks, with A columns rotated +90° and B columns -90° about Y
 * so each column's sloped face points left (A) or right (B), making the two
 * images visible from opposite left/right viewpoints.
 *
 * The caller is responsible for resizing both images to the same width and
 * height (e.g. same target stud width, top-aligned crop to the smaller
 * height, then squished to half the desired overall grid width).
 */
export function convertRgbaPairToLenticularMosaic(
  rgbaA: Uint8Array | Uint8ClampedArray,
  rgbaB: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  opts: LenticularOptions = {},
): LenticularResult {
  const dither      = opts.dither      ?? true;
  const brightness  = opts.brightness  ?? 0;
  const gamma       = opts.gamma       ?? 1.0;
  const minColorPct = opts.minColorPct ?? 0.5;
  const maxColors   = opts.maxColors   ?? 0;
  const title       = opts.title       ?? 'lenticular';

  const qOpts: QuantizeOptions = { dither, brightness, gamma, minColorPct, maxColors };
  const a = quantizeImage(rgbaA, width, height, qOpts);
  const b = quantizeImage(rgbaB, width, height, qOpts);

  const gridWidth = width * 2;
  const gridHeight = height;

  // Output column k: even → A's column k/2, odd → B's column (k-1)/2.
  const cells: LenticularCell[] = [];
  for (let row = 0; row < height; row++) {
    for (let k = 0; k < gridWidth; k++) {
      const isA = k % 2 === 0;
      const srcCol = isA ? k / 2 : (k - 1) / 2;
      const src = isA ? a : b;
      cells.push({ col: k, row, colorId: src.colorIds[row * width + srcCol], source: isA ? 'A' : 'B' });
    }
  }

  const ldr = lenticularToLdr(cells, title);

  return {
    ldr,
    cells,
    gridWidth,
    gridHeight,
    stats: {
      colorCountBeforeA: a.colorCountBefore,
      colorCountAfterA: a.colorCountAfter,
      culledCellsA: a.culledCells,
      colorCountBeforeB: b.colorCountBefore,
      colorCountAfterB: b.colorCountAfter,
      culledCellsB: b.culledCells,
      partCount: cells.length,
      colsA: width,
      colsB: width,
    },
  };
}

/** A square crop region in source-image pixel coordinates. */
export interface CropRect {
  x: number;
  y: number;
  size: number;
}

/** Read an image's natural pixel dimensions. */
export async function getImageNaturalSize(file: File): Promise<{ width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const size = { width: bmp.width, height: bmp.height };
  bmp.close();
  return size;
}

/** Centered square crop covering the image's shorter side. */
export function centerCrop(naturalWidth: number, naturalHeight: number): CropRect {
  const size = Math.min(naturalWidth, naturalHeight);
  return {
    x: Math.round((naturalWidth - size) / 2),
    y: Math.round((naturalHeight - size) / 2),
    size,
  };
}

/**
 * Crop an image File to the given square region, resize it to `tw`×`tw`,
 * then squish to `halfW`×`tw` (stretch X only). This is the per-image
 * preparation step shared by both source images before calling
 * convertRgbaPairToLenticularMosaic — since both A and B are square crops
 * resized to the same `tw`, the resulting grid height equals `tw`.
 */
export async function loadAndSquishImage(file: File, crop: CropRect, tw: number, halfW: number): Promise<ImageData> {
  const bmp = await createImageBitmap(file);
  const oc = new OffscreenCanvas(tw, tw);
  const ctx = oc.getContext('2d')!;
  ctx.drawImage(bmp, crop.x, crop.y, crop.size, crop.size, 0, 0, tw, tw);
  bmp.close();

  const oc2 = new OffscreenCanvas(halfW, tw);
  const ctx2 = oc2.getContext('2d')!;
  ctx2.drawImage(oc, 0, 0, tw, tw, 0, 0, halfW, tw);
  return ctx2.getImageData(0, 0, halfW, tw);
}
