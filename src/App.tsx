import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getColor } from './lego/legoColors';
import {
  convertRgbaPairToLenticularMosaic,
  loadAndSquishImage,
  getImageNaturalSize,
  centerCrop,
  CropRect,
  LenticularResult,
} from './lego/lenticular';
import { buildPreviewGrid } from './lego/preview';
import { Preview3D } from './components/Preview3D';
import { Preview2D } from './components/Preview2D';

// ── Styles ───────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  root: { fontFamily: 'monospace', background: '#1a1a2e', color: '#e0e0e0', minHeight: '100vh', padding: 24 },
  title: { fontSize: 28, fontWeight: 700, color: '#f0c040', marginBottom: 4 },
  subtitle: { fontSize: 13, color: '#888', marginBottom: 24 },
  dropzone: {
    border: '2px dashed #555', borderRadius: 12, padding: '24px',
    textAlign: 'center', cursor: 'pointer', transition: 'border-color .2s',
  },
  dropzoneActive: { borderColor: '#f0c040' },
  dropLabel: { fontSize: 12, color: '#f0c040', fontWeight: 700, marginBottom: 8 },
  row: { display: 'flex', gap: 20, marginBottom: 20, flexWrap: 'wrap' as const, alignItems: 'flex-start' },
  canvasWrap: { flex: '1 1 280px', minWidth: 240, borderRadius: 8, overflow: 'hidden', background: '#0d0d1a' },
  canvasLabel: { fontSize: 12, color: '#888', padding: '6px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  statsBox: { flex: '0 0 230px', background: '#0d0d1a', borderRadius: 8, padding: '16px 20px', fontSize: 13, lineHeight: 1.9 },
  placeholder: { color: '#555', fontSize: 13 },
  stat: { color: '#aaa' },
  statVal: { color: '#f0c040', fontWeight: 700 },
  controls: { display: 'flex', gap: 12, alignItems: 'center', marginBottom: 20, flexWrap: 'wrap' as const },
  slider: { accentColor: '#f0c040', width: 160 },
  btn: {
    padding: '9px 20px', borderRadius: 6, border: 'none', cursor: 'pointer',
    fontFamily: 'monospace', fontWeight: 700, fontSize: 13,
    background: '#f0c040', color: '#1a1a2e',
  },
  btnDisabled: { opacity: 0.38, cursor: 'default' },
  btnGreen: { background: '#00a86b', color: '#fff' },
  progress: { color: '#f0c040', fontSize: 13, marginBottom: 8 },
  error: { color: '#ff6b6b', fontSize: 13, marginBottom: 8 },
  steps: { background: '#0d0d1a', borderRadius: 8, padding: '14px 18px', marginTop: 24, fontSize: 13, color: '#aaa', lineHeight: 1.8 },
};

// ── Slider helper ─────────────────────────────────────────────────────────────

function SliderRow({ label, value, min, max, step, onChange, fmt }: {
  label: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; fmt?: (v: number) => string;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
      <span style={{ fontSize: 12, color: '#aaa', width: 110, flexShrink: 0 }}>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{ accentColor: '#f0c040', width: 120 }} />
      <span style={{ fontSize: 12, color: '#f0c040', width: 36 }}>{fmt ? fmt(value) : value}</span>
    </div>
  );
}

// ── Lenticular canvas draw ────────────────────────────────────────────────────

/** Draw the full interleaved A,B,A,B… placement grid. */
function drawCombined(canvas: HTMLCanvasElement, res: LenticularResult) {
  const pixelSize = Math.max(1, Math.min(8, Math.floor(600 / res.gridWidth)));
  canvas.width  = res.gridWidth  * pixelSize;
  canvas.height = res.gridHeight * pixelSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  for (const cell of res.cells) {
    ctx.fillStyle = getColor(cell.colorId).hex;
    ctx.fillRect(cell.col * pixelSize, cell.row * pixelSize, pixelSize, pixelSize);
  }
}

// ── Drop zone ──────────────────────────────────────────────────────────────────

function DropZone({ label, hint, file, onFile }: {
  label: string; hint: string; file: File | null; onFile: (f: File) => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <div style={{ flex: '1 1 260px', minWidth: 220 }}>
      <div style={S.dropLabel}>{label}</div>
      <label>
        <div style={{ ...S.dropzone, ...(dragging ? S.dropzoneActive : {}) }}
          onDragOver={e => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => {
            e.preventDefault(); setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) onFile(f);
          }}>
          <input type="file" accept=".png,.jpg,.jpeg,.webp" style={{ display: 'none' }}
            onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
          {file ? `${file.name} （クリックで変更）` : hint}
        </div>
      </label>
    </div>
  );
}

// ── Crop box ───────────────────────────────────────────────────────────────────

/** Square crop overlay over an image, draggable to move the crop region (size is fixed). */
function CropBox({ url, natural, crop, onChange }: {
  url: string; natural: { width: number; height: number }; crop: CropRect; onChange: (c: CropRect) => void;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; cropX: number; cropY: number; w: number; h: number } | null>(null);
  // Pixel size of the image container, computed from the available slot size
  // so it always matches the image's true aspect ratio (object-fit: contain,
  // computed manually) — this keeps the percentage-based crop overlay below
  // square, which CSS `aspect-ratio` + `max-height` clamping cannot guarantee.
  const [box, setBox] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    const update = () => {
      const slotW = slot.clientWidth, slotH = slot.clientHeight;
      if (!slotW || !slotH) return;
      const imgRatio = natural.width / natural.height;
      const slotRatio = slotW / slotH;
      setBox(imgRatio > slotRatio
        ? { w: slotW, h: slotW / imgRatio }
        : { w: slotH * imgRatio, h: slotH });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(slot);
    return () => ro.disconnect();
  }, [natural.width, natural.height]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = containerRef.current!.getBoundingClientRect();
    dragRef.current = { startX: e.clientX, startY: e.clientY, cropX: crop.x, cropY: crop.y, w: rect.width, h: rect.height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dxNat = (e.clientX - d.startX) / d.w * natural.width;
    const dyNat = (e.clientY - d.startY) / d.h * natural.height;
    const maxX = Math.max(0, natural.width - crop.size);
    const maxY = Math.max(0, natural.height - crop.size);
    const nx = Math.min(Math.max(d.cropX + dxNat, 0), maxX);
    const ny = Math.min(Math.max(d.cropY + dyNat, 0), maxY);
    onChange({ ...crop, x: nx, y: ny });
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const pct = (v: number, total: number) => `${(v / total) * 100}%`;

  return (
    <div ref={slotRef} style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {box.w > 0 && box.h > 0 && (
        <div ref={containerRef}
          style={{ position: 'relative', width: box.w, height: box.h, overflow: 'hidden', borderRadius: 4 }}>
          <img src={url} alt="" draggable={false}
            style={{ width: '100%', height: '100%', display: 'block', userSelect: 'none', pointerEvents: 'none' }} />
          <div
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
            style={{
              position: 'absolute',
              left: pct(crop.x, natural.width), top: pct(crop.y, natural.height),
              width: pct(crop.size, natural.width), height: pct(crop.size, natural.height),
              border: '2px solid #f0c040', boxShadow: '0 0 0 2000px rgba(0,0,0,0.55)',
              cursor: 'move', boxSizing: 'border-box', touchAction: 'none',
            }}
          />
        </div>
      )}
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export function App() {
  const combinedRef = useRef<HTMLCanvasElement>(null);

  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [urlA, setUrlA] = useState<string | null>(null);
  const [urlB, setUrlB] = useState<string | null>(null);
  const [naturalA, setNaturalA] = useState<{ width: number; height: number } | null>(null);
  const [naturalB, setNaturalB] = useState<{ width: number; height: number } | null>(null);
  const [cropA, setCropA] = useState<CropRect | null>(null);
  const [cropB, setCropB] = useState<CropRect | null>(null);

  const [targetWidth, setTargetWidth] = useState(24);
  const [dither, setDither] = useState(true);
  const [brightness, setBrightness] = useState(0);
  const [gamma, setGamma] = useState(1.0);
  const [minColorPct, setMinColorPct] = useState(0.5);
  const [maxColors, setMaxColors] = useState(0);

  const [status, setStatus] = useState<'idle' | 'converting' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');
  const [result, setResult] = useState<LenticularResult | null>(null);

  const [previewDownsample, setPreviewDownsample] = useState(true);
  const previewGrid = useMemo(
    () => result ? buildPreviewGrid(result, previewDownsample ? 64 : 512) : null,
    [result, previewDownsample],
  );

  const handleFileA = useCallback(async (f: File) => {
    if (urlA) URL.revokeObjectURL(urlA);
    setUrlA(URL.createObjectURL(f));
    setFileA(f);
    const nat = await getImageNaturalSize(f);
    setNaturalA(nat);
    setCropA(centerCrop(nat.width, nat.height));
  }, [urlA]);

  const handleFileB = useCallback(async (f: File) => {
    if (urlB) URL.revokeObjectURL(urlB);
    setUrlB(URL.createObjectURL(f));
    setFileB(f);
    const nat = await getImageNaturalSize(f);
    setNaturalB(nat);
    setCropB(centerCrop(nat.width, nat.height));
  }, [urlB]);

  const handleGenerate = useCallback(async () => {
    if (!fileA || !fileB || !cropA || !cropB) return;
    setStatus('converting'); setError('');
    try {
      const tw = Math.max(2, Math.min(512, targetWidth));
      const halfW = Math.max(1, Math.round(tw / 2));
      const [dataA, dataB] = await Promise.all([
        loadAndSquishImage(fileA, cropA, tw, halfW),
        loadAndSquishImage(fileB, cropB, tw, halfW),
      ]);
      const res = convertRgbaPairToLenticularMosaic(dataA.data, dataB.data, halfW, tw, {
        dither, brightness, gamma, minColorPct, maxColors,
        title: `${fileA.name.replace(/\.[^.]+$/, '')}_${fileB.name.replace(/\.[^.]+$/, '')}_lenticular`,
      });
      setResult(res);
      setStatus('done');
    } catch (e) {
      setError(String(e)); setStatus('error');
    }
  }, [fileA, fileB, cropA, cropB, targetWidth, dither, brightness, gamma, minColorPct, maxColors]);

  useEffect(() => {
    if (!result) return;
    const c = combinedRef.current; if (c) drawCombined(c, result);
  }, [result]);

  const handleDownload = useCallback(() => {
    if (!result) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([result.ldr], { type: 'text/plain' }));
    a.download = 'lenticular.ldr'; a.click();
  }, [result]);

  const canGenerate = !!fileA && !!fileB && !!cropA && !!cropB && status !== 'converting';

  return (
    <div style={S.root}>
      <div style={S.title}>Lenticular LEGO Art</div>
      <div style={S.subtitle}>2枚の画像から、見る角度によって絵柄が切り替わるレンチキュラーLEGOアートのLDRファイルを生成します</div>

      <div style={S.row}>
        <DropZone label="画像A（左視点で見える絵）" hint="画像Aをドラッグ&ドロップ、またはクリックして選択" file={fileA} onFile={handleFileA} />
        <DropZone label="画像B（右視点で見える絵）" hint="画像Bをドラッグ&ドロップ、またはクリックして選択" file={fileB} onFile={handleFileB} />
      </div>

      <div style={S.controls}>
        <span style={{ fontSize: 13, color: '#aaa' }}>幅: <strong style={{ color: '#f0c040' }}>{targetWidth}</strong> スタッド</span>
        <input type="range" min={8} max={128} step={4} value={targetWidth}
          onChange={e => setTargetWidth(Number(e.target.value))} style={S.slider} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: dither ? '#f0c040' : '#aaa', cursor: 'pointer', userSelect: 'none' }}>
          <input type="checkbox" checked={dither} onChange={e => setDither(e.target.checked)}
            style={{ accentColor: '#f0c040', width: 14, height: 14 }} />
          ディザリング
        </label>
        <span style={{ fontSize: 13, color: '#ff6bd6' }}>
          スロープ <strong>54200</strong> 固定・平置き・A列斜面左向き / B列斜面右向き 交互配置
        </span>
        <button style={{ ...S.btn, ...(!canGenerate ? S.btnDisabled : {}) }}
          onClick={handleGenerate} disabled={!canGenerate}>
          {status === 'converting' ? '処理中…' : '生成'}
        </button>
        {result && <button style={{ ...S.btn, ...S.btnGreen }} onClick={handleDownload}>LDRダウンロード</button>}
      </div>

      <div style={{ background: '#0d0d1a', borderRadius: 8, padding: '14px 18px', marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: '0 32px' }}>
        <div style={{ fontSize: 12, color: '#f0c040', fontWeight: 700, width: '100%', marginBottom: 8 }}>カラークリーンアップ</div>
        <div>
          <SliderRow label="最小色率 %" value={minColorPct} min={0} max={5} step={0.5} onChange={setMinColorPct} fmt={v => v.toFixed(1)} />
          <SliderRow label="最大色数" value={maxColors} min={0} max={20} step={1} onChange={setMaxColors} fmt={v => v === 0 ? '∞' : String(v)} />
        </div>
        <div>
          <SliderRow label="明度補正" value={brightness} min={-50} max={50} step={5} onChange={setBrightness} fmt={v => (v >= 0 ? '+' : '') + v} />
          <SliderRow label="ガンマ" value={gamma} min={0.5} max={2.0} step={0.1} onChange={setGamma} fmt={v => v.toFixed(1)} />
        </div>
      </div>

      {error && <div style={S.error}>Error: {error}</div>}

      <div style={S.row}>
        <div style={S.canvasWrap}>
          <div style={S.canvasLabel}>
            <span>原画像A（左視点・クロップ範囲をドラッグ）</span>
            {urlA && naturalA && cropA && (
              <button style={{ ...S.btn, padding: '3px 10px', fontSize: 11 }}
                onClick={() => setCropA(centerCrop(naturalA.width, naturalA.height))}>中央</button>
            )}
          </div>
          <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8 }}>
            {urlA && naturalA && cropA
              ? <CropBox url={urlA} natural={naturalA} crop={cropA} onChange={setCropA} />
              : <span style={S.placeholder}>画像未選択</span>}
          </div>
        </div>
        <div style={S.canvasWrap}>
          <div style={S.canvasLabel}>
            <span>原画像B（右視点・クロップ範囲をドラッグ）</span>
            {urlB && naturalB && cropB && (
              <button style={{ ...S.btn, padding: '3px 10px', fontSize: 11 }}
                onClick={() => setCropB(centerCrop(naturalB.width, naturalB.height))}>中央</button>
            )}
          </div>
          <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8 }}>
            {urlB && naturalB && cropB
              ? <CropBox url={urlB} natural={naturalB} crop={cropB} onChange={setCropB} />
              : <span style={S.placeholder}>画像未選択</span>}
          </div>
        </div>
        <div style={S.canvasWrap}>
          <div style={S.canvasLabel}>
            <span>配置プレビュー{result ? ` (${result.gridWidth}×${result.gridHeight} スタッド)` : ''}</span>
          </div>
          <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8, overflow: 'hidden' }}>
            {result
              ? <canvas ref={combinedRef}
                  style={{ display: 'block', maxWidth: '100%', maxHeight: '264px', imageRendering: 'pixelated' }} />
              : <span style={S.placeholder}>生成すると表示されます</span>}
          </div>
        </div>
        {result && (
          <div style={S.statsBox}>
            <div style={{ color: '#f0c040', fontWeight: 700, marginBottom: 8 }}>Stats</div>
            <div style={S.stat}>グリッド: <span style={S.statVal}>{result.gridWidth}×{result.gridHeight}</span></div>
            <div style={S.stat}>パーツ数: <span style={S.statVal}>{result.stats.partCount.toLocaleString()}</span></div>
            <div style={S.stat}>全てスロープ <span style={S.statVal}>54200</span></div>
            <div style={{ borderTop: '1px solid #333', marginTop: 8, paddingTop: 8 }}>
              <div style={{ color: '#f0c040', fontSize: 11, marginBottom: 4 }}>列使用数</div>
              <div style={S.stat}>A列 (斜面左向き): <span style={S.statVal}>{result.stats.colsA}</span></div>
              <div style={S.stat}>B列 (斜面右向き): <span style={S.statVal}>{result.stats.colsB}</span></div>
            </div>
            <div style={{ borderTop: '1px solid #333', marginTop: 8, paddingTop: 8 }}>
              <div style={{ color: '#f0c040', fontSize: 11, marginBottom: 4 }}>カラーA</div>
              <div style={S.stat}>色数 (前→後): <span style={S.statVal}>{result.stats.colorCountBeforeA}→{result.stats.colorCountAfterA}</span></div>
              <div style={S.stat}>culled: <span style={S.statVal}>{result.stats.culledCellsA.toLocaleString()}</span></div>
            </div>
            <div style={{ borderTop: '1px solid #333', marginTop: 8, paddingTop: 8 }}>
              <div style={{ color: '#f0c040', fontSize: 11, marginBottom: 4 }}>カラーB</div>
              <div style={S.stat}>色数 (前→後): <span style={S.statVal}>{result.stats.colorCountBeforeB}→{result.stats.colorCountAfterB}</span></div>
              <div style={S.stat}>culled: <span style={S.statVal}>{result.stats.culledCellsB.toLocaleString()}</span></div>
            </div>
            <div style={{ borderTop: '1px solid #333', marginTop: 8, paddingTop: 8 }}>
              <div style={{ color: '#f0c040', fontSize: 11, marginBottom: 4 }}>ディザリング</div>
              <div style={S.stat}><span style={{ ...S.statVal, color: dither ? '#00e88a' : '#aaa' }}>{dither ? 'ON (Floyd–Steinberg)' : 'OFF'}</span></div>
            </div>
          </div>
        )}
      </div>

      {result && previewGrid && (
        <div style={S.row}>
          <div style={{ ...S.canvasWrap, flex: '1 1 420px' }}>
            <div style={S.canvasLabel}>
              <span>3Dビュー（ドラッグで回転 — 左に振るとA、右に振るとB）</span>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: previewDownsample ? '#f0c040' : '#aaa', cursor: 'pointer', userSelect: 'none' }}>
                <input type="checkbox" checked={previewDownsample} onChange={e => setPreviewDownsample(e.target.checked)}
                  style={{ accentColor: '#f0c040', width: 12, height: 12 }} />
                プレビュー間引き(64)
              </label>
            </div>
            <div style={{ height: 360 }}>
              <Preview3D grid={previewGrid} />
            </div>
          </div>
          <div style={{ ...S.canvasWrap, flex: '1 1 320px' }}>
            <div style={S.canvasLabel}>
              <span>2D切替プレビュー（スライダーまたはドラッグで視点切替）</span>
            </div>
            <div style={{ height: 360, padding: 8 }}>
              <Preview2D grid={previewGrid} />
            </div>
          </div>
        </div>
      )}

      <div style={S.steps}>
        <div style={{ color: '#f0c040', fontWeight: 700, marginBottom: 6 }}>使い方</div>
        <div>① 画像A（左視点で見える絵）と画像B（右視点で見える絵）をそれぞれドロップ</div>
        <div>② パラメータを調整して「生成」をクリック</div>
        <div>③ 「LDRダウンロード」で保存し、Stud.io などで開く</div>
      </div>
    </div>
  );
}
