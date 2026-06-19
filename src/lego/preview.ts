import { getColor } from './legoColors';
import { LenticularResult } from './lenticular';

// ── Shared preview-grid extraction ──────────────────────────────────────────
//
// Both the 3D view and the 2D A/B-slider view are derived from the same
// per-source colorId grids (one halfW×gridHeight grid per image, A and B),
// optionally downsampled (nearest-neighbor) for performance. This keeps the
// previews and the LDR output in sync while letting heavy grids (e.g. 128
// studs → 16,384 cells) render a lighter preview.

export interface PreviewGrid {
  /** Per-image grid width (= result.stats.colsA = colsB), after downsampling. */
  cols: number;
  /** Per-image grid height (= result.gridHeight), after downsampling. */
  rows: number;
  /** colorId grid for image A, row-major, length cols*rows. */
  idsA: Int32Array;
  /** colorId grid for image B, row-major, length cols*rows. */
  idsB: Int32Array;
}

/**
 * Split a LenticularResult's interleaved cells back into per-source
 * (A/B) colorId grids of size halfW×gridHeight, downsampling
 * (nearest-neighbor) so that max(cols, rows) <= maxSide.
 */
export function buildPreviewGrid(result: LenticularResult, maxSide = 64): PreviewGrid {
  const halfW = result.stats.colsA;
  const h = result.gridHeight;
  const idsAFull = new Int32Array(halfW * h);
  const idsBFull = new Int32Array(halfW * h);
  for (const cell of result.cells) {
    const srcCol = cell.source === 'A' ? cell.col / 2 : (cell.col - 1) / 2;
    (cell.source === 'A' ? idsAFull : idsBFull)[cell.row * halfW + srcCol] = cell.colorId;
  }

  if (halfW <= maxSide && h <= maxSide) {
    return { cols: halfW, rows: h, idsA: idsAFull, idsB: idsBFull };
  }

  const scale = maxSide / Math.max(halfW, h);
  const cols = Math.max(1, Math.round(halfW * scale));
  const rows = Math.max(1, Math.round(h * scale));
  const idsA = new Int32Array(cols * rows);
  const idsB = new Int32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const sr = Math.min(h - 1, Math.floor(r / scale));
    for (let c = 0; c < cols; c++) {
      const sc = Math.min(halfW - 1, Math.floor(c / scale));
      idsA[r * cols + c] = idsAFull[sr * halfW + sc];
      idsB[r * cols + c] = idsBFull[sr * halfW + sc];
    }
  }
  return { cols, rows, idsA, idsB };
}

/**
 * Render a per-source colorId grid (cols×rows) as an RGBA buffer, with each
 * source pixel duplicated horizontally into a 2-wide cell — reconstructing
 * the original (pre-squish) square image as seen from one viewpoint.
 */
export function gridToRgba(ids: Int32Array, cols: number, rows: number): { width: number; height: number; data: Uint8ClampedArray } {
  const width = cols * 2;
  const data = new Uint8ClampedArray(width * rows * 4);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const color = getColor(ids[r * cols + c]);
      for (let dx = 0; dx < 2; dx++) {
        const i = (r * width + (c * 2 + dx)) * 4;
        data[i] = color.r; data[i + 1] = color.g; data[i + 2] = color.b; data[i + 3] = 255;
      }
    }
  }
  return { width, height: rows, data };
}
