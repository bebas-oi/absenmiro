import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Move,
  PenTool,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Stamp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SharedSchoolAssets } from '../types';
import { compressStampOrSignatureFile } from '../utils/imageCompression';
import { isFirestoreQuotaError, saveCloudSchoolAssets } from '../services/firestoreService';
import { showConfirmDialog, showSuccessToast, showWarningToast } from '../utils/alerts';

export const EKSTRA_PRINT_PREFS_STORAGE_KEY = 'mi_rowosari_ekstra_print_assets_v1';

export interface EkstraPrintAssetPrefs {
  includeHeadSign: boolean;
  includeStamp: boolean;
  includePembinaSign: boolean;
  stampX: number;
  stampY: number;
  stampSize: number;
  headSignX: number;
  headSignY: number;
  headSignScale: number;
  pembinaSignX: number;
  pembinaSignY: number;
  pembinaSignScale: number;
  pembinaSignUrl?: string;
  pembinaSignByName?: Record<string, string>;
}

export const DEFAULT_EKSTRA_PRINT_PREFS: EkstraPrintAssetPrefs = {
  includeHeadSign: true,
  includeStamp: true,
  includePembinaSign: true,
  stampX: 10,
  stampY: -5,
  stampSize: 82,
  headSignX: 46,
  headSignY: 5,
  headSignScale: 100,
  pembinaSignX: 46,
  pembinaSignY: 5,
  pembinaSignScale: 100,
};

export interface EkstraSignatureSpec {
  city: string;
  dateLabel: string;
  leftTitle?: string;
  leftSubtitle?: string;
  leftName?: string;
  leftNip?: string;
  rightTitle: string;
  rightSubtitle?: string;
  rightName: string;
  rightNip?: string;
  /** Optional 3rd line above right header (e.g. "Ditetapkan di Rowosari" + "Pada tanggal ...") */
  rightTopNote?: string;
  headmasterOnLeft?: boolean;
  compact?: boolean;
  tight?: boolean;
}

function escHtml(value: string | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatEkstraNip(nip?: string | null): string {
  const clean = String(nip ?? '').trim();
  if (!clean || clean === '-' || clean === '—' || /^0+$/.test(clean)) {
    return '-';
  }
  return clean;
}

export function clampEkstraPrefNumber(
  val: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function normalizeSignerKey(name?: string | null): string {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function resolvePembinaSignatureUrl(
  prefs: EkstraPrintAssetPrefs,
  signerName?: string | null
): string {
  const key = normalizeSignerKey(signerName);
  if (key && prefs.pembinaSignByName && prefs.pembinaSignByName[key]) {
    return prefs.pembinaSignByName[key];
  }
  return prefs.pembinaSignUrl || '';
}

export function loadEkstraPrintAssetPrefs(): EkstraPrintAssetPrefs {
  try {
    const raw = localStorage.getItem(EKSTRA_PRINT_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_EKSTRA_PRINT_PREFS };
    const parsed = JSON.parse(raw) as Partial<EkstraPrintAssetPrefs>;
    const pembinaMap: Record<string, string> = {};
    if (parsed.pembinaSignByName && typeof parsed.pembinaSignByName === 'object') {
      Object.entries(parsed.pembinaSignByName).forEach(([k, v]) => {
        if (typeof v === 'string' && v.startsWith('data:image/')) {
          pembinaMap[k] = v;
        }
      });
    }
    return {
      includeHeadSign: parsed.includeHeadSign !== false,
      includeStamp: parsed.includeStamp !== false,
      includePembinaSign: parsed.includePembinaSign !== false,
      stampX: clampEkstraPrefNumber(parsed.stampX, -120, 220, DEFAULT_EKSTRA_PRINT_PREFS.stampX),
      stampY: clampEkstraPrefNumber(parsed.stampY, -60, 60, DEFAULT_EKSTRA_PRINT_PREFS.stampY),
      stampSize: clampEkstraPrefNumber(parsed.stampSize, 40, 170, DEFAULT_EKSTRA_PRINT_PREFS.stampSize),
      headSignX: clampEkstraPrefNumber(parsed.headSignX, -120, 220, DEFAULT_EKSTRA_PRINT_PREFS.headSignX),
      headSignY: clampEkstraPrefNumber(parsed.headSignY, -60, 60, DEFAULT_EKSTRA_PRINT_PREFS.headSignY),
      headSignScale: clampEkstraPrefNumber(
        parsed.headSignScale,
        40,
        200,
        DEFAULT_EKSTRA_PRINT_PREFS.headSignScale
      ),
      pembinaSignX: clampEkstraPrefNumber(
        parsed.pembinaSignX,
        -120,
        220,
        DEFAULT_EKSTRA_PRINT_PREFS.pembinaSignX
      ),
      pembinaSignY: clampEkstraPrefNumber(
        parsed.pembinaSignY,
        -60,
        60,
        DEFAULT_EKSTRA_PRINT_PREFS.pembinaSignY
      ),
      pembinaSignScale: clampEkstraPrefNumber(
        parsed.pembinaSignScale,
        40,
        200,
        DEFAULT_EKSTRA_PRINT_PREFS.pembinaSignScale
      ),
      pembinaSignUrl:
        typeof parsed.pembinaSignUrl === 'string' && parsed.pembinaSignUrl.startsWith('data:image/')
          ? parsed.pembinaSignUrl
          : undefined,
      pembinaSignByName: pembinaMap,
    };
  } catch {
    return { ...DEFAULT_EKSTRA_PRINT_PREFS };
  }
}

export function saveEkstraPrintAssetPrefs(prefs: EkstraPrintAssetPrefs): void {
  try {
    localStorage.setItem(EKSTRA_PRINT_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

function getSignBoxMetrics(compact: boolean, tight = false) {
  if (tight) {
    return {
      boxW: 230,
      boxH: 46,
      baseSignW: 122,
      baseSignH: 40,
      stampScaleFactor: 0.76,
      headerMinH: 22,
      marginTop: 4,
      boxMarginV: 2,
      lineHeight: 1.22,
      fontSize: '9.8px',
      nipFontSize: '9.2px',
      nipMinH: 12,
    };
  }
  return {
    boxW: 240,
    boxH: compact ? 54 : 72,
    baseSignW: compact ? 132 : 148,
    baseSignH: compact ? 45 : 60,
    stampScaleFactor: compact ? 0.82 : 1,
    headerMinH: compact ? 26 : 36,
    marginTop: compact ? 7 : 18,
    boxMarginV: compact ? 2 : 4,
    lineHeight: compact ? 1.28 : 1.35,
    fontSize: compact ? '10.4px' : '11.5px',
    nipFontSize: compact ? '9.8px' : '11px',
    nipMinH: compact ? 13 : 15,
  };
}

/**
 * Generates aligned, equal-width, baseline-locked print HTML for all 7 Ekstrakurikuler documents.
 * Uses saved drag/resize coordinates and strictly avoids overlaying text by default.
 */
export function buildEkstraSignatureBlockHtml(options: {
  spec: EkstraSignatureSpec;
  prefs: EkstraPrintAssetPrefs;
  assets: SharedSchoolAssets | null;
}): string {
  const { spec, prefs, assets } = options;
  const compact = Boolean(spec.compact);
  const tight = Boolean(spec.tight);
  const m = getSignBoxMetrics(compact, tight);
  const headmasterOnLeft = Boolean(spec.headmasterOnLeft);

  const formattedLeftNip = formatEkstraNip(spec.leftNip);
  const formattedRightNip = formatEkstraNip(spec.rightNip);

  const stampSize = Math.round(prefs.stampSize * m.stampScaleFactor);
  const headW = Math.round((m.baseSignW * prefs.headSignScale) / 100);
  const headH = Math.round((m.baseSignH * prefs.headSignScale) / 100);
  const pemW = Math.round((m.baseSignW * prefs.pembinaSignScale) / 100);
  const pemH = Math.round((m.baseSignH * prefs.pembinaSignScale) / 100);

  const secondarySignerName = headmasterOnLeft ? spec.rightName : spec.leftName;
  const pembinaSignUrl = resolvePembinaSignatureUrl(prefs, secondarySignerName);

  const renderSignatureVisuals = (isHead: boolean) => {
    const layers: string[] = [];
    if (isHead) {
      if (prefs.includeStamp && assets?.customStampUrl) {
        layers.push(
          `<img src="${escHtml(assets.customStampUrl)}" alt="Stempel Madrasah" style="position:absolute;left:${prefs.stampX}px;top:${prefs.stampY}px;width:${stampSize}px;height:${stampSize}px;object-fit:contain;opacity:0.86;mix-blend-mode:multiply;pointer-events:none;z-index:2;" />`
        );
      }
      if (prefs.includeHeadSign && assets?.customSignatureUrl) {
        layers.push(
          `<img src="${escHtml(assets.customSignatureUrl)}" alt="TTD Kepala Madrasah" style="position:absolute;left:${prefs.headSignX}px;top:${prefs.headSignY}px;width:${headW}px;height:${headH}px;object-fit:contain;mix-blend-mode:multiply;pointer-events:none;z-index:3;" />`
        );
      }
    } else if (prefs.includePembinaSign && pembinaSignUrl) {
      layers.push(
        `<img src="${escHtml(pembinaSignUrl)}" alt="TTD Pembina" style="position:absolute;left:${prefs.pembinaSignX}px;top:${prefs.pembinaSignY}px;width:${pemW}px;height:${pemH}px;object-fit:contain;mix-blend-mode:multiply;pointer-events:none;z-index:3;" />`
      );
    }
    return `<div style="position:relative;width:${m.boxW}px;height:${m.boxH}px;margin:${m.boxMarginV}px auto;overflow:visible;">${layers.join('')}</div>`;
  };

  const renderNameAndNip = (name: string, formattedNip: string) => `
    <div style="position:relative;z-index:5;margin-top:${tight ? 2 : 3}px;">
      <div style="font-weight:700;text-decoration:underline;line-height:1.2;">${escHtml(name)}</div>
      <div style="font-size:${m.nipFontSize};min-height:${m.nipMinH}px;line-height:1.2;margin-top:${tight ? 1 : 2}px;">
        ${formattedNip !== '-' ? `NIP. ${escHtml(formattedNip)}` : '&nbsp;'}
      </div>
    </div>
  `;

  if (!spec.leftTitle) {
    return `
      <div style="margin-top:${m.marginTop}px;display:flex;justify-content:flex-end;page-break-inside:avoid;break-inside:avoid;">
        <div style="width:270px;text-align:center;font-size:${m.fontSize};line-height:${m.lineHeight};margin-right:6px;">
          <div style="min-height:${m.headerMinH}px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;position:relative;z-index:4;">
            ${spec.rightTopNote ? `<div>${escHtml(spec.rightTopNote)}</div>` : ''}
            <div>${escHtml(spec.city)}${spec.dateLabel ? `, ${escHtml(spec.dateLabel)}` : ''}</div>
            <div style="font-weight:700;">${escHtml(spec.rightTitle)}</div>
            ${spec.rightSubtitle ? `<div style="font-weight:700;">${escHtml(spec.rightSubtitle)}</div>` : ''}
          </div>
          ${renderSignatureVisuals(true)}
          ${renderNameAndNip(spec.rightName, formattedRightNip)}
        </div>
      </div>
    `;
  }

  return `
    <div style="margin-top:${m.marginTop}px;display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start;width:100%;page-break-inside:avoid;break-inside:avoid;">
      <div style="display:flex;justify-content:center;">
        <div style="width:100%;max-width:270px;text-align:center;font-size:${m.fontSize};line-height:${m.lineHeight};">
          <div style="min-height:${m.headerMinH}px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;position:relative;z-index:4;">
            <div>${escHtml(spec.leftTitle)}</div>
            ${spec.leftSubtitle ? `<div style="font-weight:700;">${escHtml(spec.leftSubtitle)}</div>` : ''}
          </div>
          ${renderSignatureVisuals(headmasterOnLeft)}
          ${renderNameAndNip(spec.leftName || '', formattedLeftNip)}
        </div>
      </div>
      <div style="display:flex;justify-content:center;">
        <div style="width:100%;max-width:270px;text-align:center;font-size:${m.fontSize};line-height:${m.lineHeight};">
          <div style="min-height:${m.headerMinH}px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;position:relative;z-index:4;">
            <div>${escHtml(spec.city)}${spec.dateLabel ? `, ${escHtml(spec.dateLabel)}` : ''}</div>
            <div style="font-weight:700;">${escHtml(spec.rightTitle)}</div>
            ${spec.rightSubtitle ? `<div style="font-weight:700;">${escHtml(spec.rightSubtitle)}</div>` : ''}
          </div>
          ${renderSignatureVisuals(!headmasterOnLeft)}
          ${renderNameAndNip(spec.rightName, formattedRightNip)}
        </div>
      </div>
    </div>
  `;
}

type DragTarget = 'stamp' | 'headSign' | 'pembinaSign';

interface InteractiveSignatureBlockProps {
  spec: EkstraSignatureSpec;
  prefs: EkstraPrintAssetPrefs;
  assets: SharedSchoolAssets | null;
  onUpdatePrefs: (patch: Partial<EkstraPrintAssetPrefs>) => void;
  interactive?: boolean;
}

export const EkstraInteractiveSignatureBlock: React.FC<InteractiveSignatureBlockProps> = ({
  spec,
  prefs,
  assets,
  onUpdatePrefs,
  interactive = true,
}) => {
  const compact = Boolean(spec.compact);
  const tight = Boolean(spec.tight);
  const m = getSignBoxMetrics(compact, tight);
  const headmasterOnLeft = Boolean(spec.headmasterOnLeft);

  const formattedLeftNip = formatEkstraNip(spec.leftNip);
  const formattedRightNip = formatEkstraNip(spec.rightNip);

  const stampSize = Math.round(prefs.stampSize * m.stampScaleFactor);
  const headW = Math.round((m.baseSignW * prefs.headSignScale) / 100);
  const headH = Math.round((m.baseSignH * prefs.headSignScale) / 100);
  const pemW = Math.round((m.baseSignW * prefs.pembinaSignScale) / 100);
  const pemH = Math.round((m.baseSignH * prefs.pembinaSignScale) / 100);

  const secondarySignerName = headmasterOnLeft ? spec.rightName : spec.leftName;
  const pembinaSignUrl = resolvePembinaSignatureUrl(prefs, secondarySignerName);

  const [draggingAsset, setDraggingAsset] = useState<{
    mode: 'move' | 'resize';
    target: DragTarget;
  } | null>(null);

  const dragRef = useRef<{
    mode: 'move' | 'resize';
    target: DragTarget;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origSize: number;
  } | null>(null);

  const onUpdateRef = useRef(onUpdatePrefs);
  onUpdateRef.current = onUpdatePrefs;

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = Math.round(e.clientX - drag.startClientX);
      const dy = Math.round(e.clientY - drag.startClientY);

      if (drag.mode === 'move') {
        if (drag.target === 'stamp') {
          onUpdateRef.current({ stampX: drag.origX + dx, stampY: drag.origY + dy });
        } else if (drag.target === 'headSign') {
          onUpdateRef.current({ headSignX: drag.origX + dx, headSignY: drag.origY + dy });
        } else {
          onUpdateRef.current({ pembinaSignX: drag.origX + dx, pembinaSignY: drag.origY + dy });
        }
      } else {
        const delta = Math.round((dx + dy) / 2);
        if (drag.target === 'stamp') {
          onUpdateRef.current({ stampSize: drag.origSize + delta });
        } else if (drag.target === 'headSign') {
          onUpdateRef.current({ headSignScale: drag.origSize + Math.round(delta * 0.85) });
        } else {
          onUpdateRef.current({ pembinaSignScale: drag.origSize + Math.round(delta * 0.85) });
        }
      }
    };

    const handlePointerUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      setDraggingAsset(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const startDrag = (e: React.PointerEvent, mode: 'move' | 'resize', target: DragTarget) => {
    if (!interactive) return;
    e.preventDefault();
    e.stopPropagation();
    const origX =
      target === 'stamp'
        ? prefs.stampX
        : target === 'headSign'
        ? prefs.headSignX
        : prefs.pembinaSignX;
    const origY =
      target === 'stamp'
        ? prefs.stampY
        : target === 'headSign'
        ? prefs.headSignY
        : prefs.pembinaSignY;
    const origSize =
      target === 'stamp'
        ? prefs.stampSize
        : target === 'headSign'
        ? prefs.headSignScale
        : prefs.pembinaSignScale;

    dragRef.current = {
      mode,
      target,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
      origSize,
    };
    setDraggingAsset({ mode, target });
  };

  const renderSignBox = (isHead: boolean) => {
    const showGuide = interactive;
    return (
      <div
        style={{
          position: 'relative',
          width: `${m.boxW}px`,
          height: `${m.boxH}px`,
          margin: `${m.boxMarginV}px auto`,
        }}
        className={
          showGuide
            ? 'border border-dashed border-slate-300/90 bg-slate-50/40 rounded-md print:border-0 print:bg-transparent'
            : ''
        }
      >
        {isHead ? (
          <>
            {prefs.includeStamp && assets?.customStampUrl && (
              <div
                onPointerDown={(e) => startDrag(e, 'move', 'stamp')}
                style={{
                  left: `${prefs.stampX}px`,
                  top: `${prefs.stampY}px`,
                  width: `${stampSize}px`,
                  height: `${stampSize}px`,
                }}
                title={interactive ? 'Seret untuk menggeser Stempel Madrasah' : undefined}
                className={`group absolute z-20 select-none touch-none rounded ${
                  interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
                } ${
                  draggingAsset?.target === 'stamp'
                    ? 'ring-2 ring-blue-500 ring-dashed bg-blue-50/15'
                    : interactive
                    ? 'hover:outline-1 hover:outline-dashed hover:outline-blue-500'
                    : ''
                }`}
              >
                <img
                  src={assets.customStampUrl}
                  alt="Stempel Madrasah"
                  draggable={false}
                  style={{ mixBlendMode: 'multiply' }}
                  className="w-full h-full object-contain opacity-[0.86] pointer-events-none"
                />
                {interactive && (
                  <button
                    type="button"
                    onPointerDown={(e) => startDrag(e, 'resize', 'stamp')}
                    title="Tarik sudut untuk ubah ukuran Stempel"
                    aria-label="Ubah ukuran stempel"
                    className="print:hidden absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white shadow cursor-nwse-resize opacity-85 group-hover:opacity-100"
                  />
                )}
              </div>
            )}

            {prefs.includeHeadSign && assets?.customSignatureUrl && (
              <div
                onPointerDown={(e) => startDrag(e, 'move', 'headSign')}
                style={{
                  left: `${prefs.headSignX}px`,
                  top: `${prefs.headSignY}px`,
                  width: `${headW}px`,
                  height: `${headH}px`,
                }}
                title={interactive ? 'Seret untuk menggeser TTD Kepala Madrasah' : undefined}
                className={`group absolute z-30 select-none touch-none rounded ${
                  interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
                } ${
                  draggingAsset?.target === 'headSign'
                    ? 'ring-2 ring-emerald-600 ring-dashed bg-emerald-50/15'
                    : interactive
                    ? 'hover:outline-1 hover:outline-dashed hover:outline-emerald-600'
                    : ''
                }`}
              >
                <img
                  src={assets.customSignatureUrl}
                  alt="TTD Kepala Madrasah"
                  draggable={false}
                  style={{ mixBlendMode: 'multiply' }}
                  className="w-full h-full object-contain pointer-events-none"
                />
                {interactive && (
                  <button
                    type="button"
                    onPointerDown={(e) => startDrag(e, 'resize', 'headSign')}
                    title="Tarik sudut untuk ubah ukuran TTD Kepala"
                    aria-label="Ubah ukuran TTD Kepala"
                    className="print:hidden absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-emerald-600 border-2 border-white shadow cursor-nwse-resize opacity-85 group-hover:opacity-100"
                  />
                )}
              </div>
            )}

            {interactive && !assets?.customSignatureUrl && !assets?.customStampUrl && (
              <div className="print:hidden absolute inset-0 flex items-center justify-center text-[10px] font-sans text-slate-400 pointer-events-none px-3 text-center">
                Belum ada gambar TTD Kepala / Stempel
              </div>
            )}
          </>
        ) : (
          <>
            {prefs.includePembinaSign && pembinaSignUrl ? (
              <div
                onPointerDown={(e) => startDrag(e, 'move', 'pembinaSign')}
                style={{
                  left: `${prefs.pembinaSignX}px`,
                  top: `${prefs.pembinaSignY}px`,
                  width: `${pemW}px`,
                  height: `${pemH}px`,
                }}
                title={interactive ? 'Seret untuk menggeser TTD Pembina / Notulis' : undefined}
                className={`group absolute z-30 select-none touch-none rounded ${
                  interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
                } ${
                  draggingAsset?.target === 'pembinaSign'
                    ? 'ring-2 ring-teal-600 ring-dashed bg-teal-50/15'
                    : interactive
                    ? 'hover:outline-1 hover:outline-dashed hover:outline-teal-600'
                    : ''
                }`}
              >
                <img
                  src={pembinaSignUrl}
                  alt="TTD Pembina"
                  draggable={false}
                  style={{ mixBlendMode: 'multiply' }}
                  className="w-full h-full object-contain pointer-events-none"
                />
                {interactive && (
                  <button
                    type="button"
                    onPointerDown={(e) => startDrag(e, 'resize', 'pembinaSign')}
                    title="Tarik sudut untuk ubah ukuran TTD Pembina"
                    aria-label="Ubah ukuran TTD Pembina"
                    className="print:hidden absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-teal-600 border-2 border-white shadow cursor-nwse-resize opacity-85 group-hover:opacity-100"
                  />
                )}
              </div>
            ) : (
              interactive && (
                <div className="print:hidden absolute inset-0 flex items-center justify-center text-[10px] font-sans text-slate-400 pointer-events-none px-3 text-center">
                  {prefs.includePembinaSign
                    ? 'TTD Pembina belum diunggah (opsional / bisa unggah di panel)'
                    : 'TTD Pembina dinonaktifkan'}
                </div>
              )
            )}
          </>
        )}
      </div>
    );
  };

  if (!spec.leftTitle) {
    return (
      <div
        style={{
          marginTop: `${m.marginTop}px`,
          fontFamily: "'Times New Roman', Times, serif",
        }}
        className="flex justify-end text-black"
      >
        <div
          style={{
            width: '270px',
            fontSize: m.fontSize,
            lineHeight: m.lineHeight,
          }}
          className="text-center mr-1.5"
        >
          <div
            style={{ minHeight: `${m.headerMinH}px` }}
            className="flex flex-col justify-end items-center relative z-10 select-none"
          >
            {spec.rightTopNote && <div>{spec.rightTopNote}</div>}
            <div>
              {spec.city}
              {spec.dateLabel ? `, ${spec.dateLabel}` : ''}
            </div>
            <div className="font-bold">{spec.rightTitle}</div>
            {spec.rightSubtitle && <div className="font-bold">{spec.rightSubtitle}</div>}
          </div>
          {renderSignBox(true)}
          <div className={`relative z-20 ${tight ? 'mt-[2px]' : 'mt-[3px]'} select-none`}>
            <div className="font-bold underline leading-[1.2]">{spec.rightName}</div>
            <div
              style={{ fontSize: m.nipFontSize, minHeight: `${m.nipMinH}px` }}
              className={`leading-[1.2] ${tight ? 'mt-[1px]' : 'mt-[2px]'}`}
            >
              {formattedRightNip !== '-' ? `NIP. ${formattedRightNip}` : '\u00A0'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        marginTop: `${m.marginTop}px`,
        fontFamily: "'Times New Roman', Times, serif",
      }}
      className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-start w-full text-black"
    >
      <div className="flex justify-center">
        <div
          style={{ fontSize: m.fontSize, lineHeight: m.lineHeight }}
          className="w-full max-w-[270px] text-center"
        >
          <div
            style={{ minHeight: `${m.headerMinH}px` }}
            className="flex flex-col justify-end items-center relative z-10 select-none"
          >
            <div>{spec.leftTitle}</div>
            {spec.leftSubtitle && <div className="font-bold">{spec.leftSubtitle}</div>}
          </div>
          {renderSignBox(headmasterOnLeft)}
          <div className={`relative z-20 ${tight ? 'mt-[2px]' : 'mt-[3px]'} select-none`}>
            <div className="font-bold underline leading-[1.2]">{spec.leftName || ''}</div>
            <div
              style={{ fontSize: m.nipFontSize, minHeight: `${m.nipMinH}px` }}
              className={`leading-[1.2] ${tight ? 'mt-[1px]' : 'mt-[2px]'}`}
            >
              {formattedLeftNip !== '-' ? `NIP. ${formattedLeftNip}` : '\u00A0'}
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-center">
        <div
          style={{ fontSize: m.fontSize, lineHeight: m.lineHeight }}
          className="w-full max-w-[270px] text-center"
        >
          <div
            style={{ minHeight: `${m.headerMinH}px` }}
            className="flex flex-col justify-end items-center relative z-10 select-none"
          >
            <div>
              {spec.city}
              {spec.dateLabel ? `, ${spec.dateLabel}` : ''}
            </div>
            <div className="font-bold">{spec.rightTitle}</div>
            {spec.rightSubtitle && <div className="font-bold">{spec.rightSubtitle}</div>}
          </div>
          {renderSignBox(!headmasterOnLeft)}
          <div className={`relative z-20 ${tight ? 'mt-[2px]' : 'mt-[3px]'} select-none`}>
            <div className="font-bold underline leading-[1.2]">{spec.rightName}</div>
            <div
              style={{ fontSize: m.nipFontSize, minHeight: `${m.nipMinH}px` }}
              className={`leading-[1.2] ${tight ? 'mt-[1px]' : 'mt-[2px]'}`}
            >
              {formattedRightNip !== '-' ? `NIP. ${formattedRightNip}` : '\u00A0'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface EkstraPreviewPage {
  id: string;
  kopHtml: string;
  bodyHtml: string;
  signatureSpec?: EkstraSignatureSpec;
  pageLabel?: string;
}

interface EkstraPrintStudioModalProps {
  mode: 'preview' | 'assets';
  onChangeMode: (mode: 'preview' | 'assets') => void;
  onClose: () => void;
  docTitle: string;
  orientation?: 'portrait' | 'landscape';
  headerExtra?: React.ReactNode;
  pages: EkstraPreviewPage[];
  activeSignatureSpec: EkstraSignatureSpec;
  prefs: EkstraPrintAssetPrefs;
  onUpdatePrefs: (patch: Partial<EkstraPrintAssetPrefs>) => void;
  onResetPrefs: () => void;
  assets: SharedSchoolAssets | null;
  onAssetsUpdated: (next: SharedSchoolAssets) => void;
  onPrintNow: () => void;
  supportsBlanko?: boolean;
  blankoMode?: boolean;
  onToggleBlanko?: (blanko: boolean) => void;
}

export const EkstraPrintStudioModal: React.FC<EkstraPrintStudioModalProps> = ({
  mode,
  onChangeMode,
  onClose,
  docTitle,
  orientation = 'portrait',
  headerExtra,
  pages,
  activeSignatureSpec,
  prefs,
  onUpdatePrefs,
  onResetPrefs,
  assets,
  onAssetsUpdated,
  onPrintNow,
  supportsBlanko = false,
  blankoMode = false,
  onToggleBlanko,
}) => {
  const isLandscape = orientation === 'landscape';
  const [uploadingField, setUploadingField] = useState<
    'customSignatureUrl' | 'customStampUrl' | 'pembinaSign' | null
  >(null);
  const [showInlineControls, setShowInlineControls] = useState(true);

  const hasTwoColumns = Boolean(activeSignatureSpec.leftTitle);
  const secondarySignerName = activeSignatureSpec.headmasterOnLeft
    ? activeSignatureSpec.rightName
    : activeSignatureSpec.leftName;
  const secondaryRoleLabel = activeSignatureSpec.headmasterOnLeft
    ? activeSignatureSpec.rightTitle
    : activeSignatureSpec.leftTitle || 'Pembina Ekstrakurikuler';
  const pembinaKey = normalizeSignerKey(secondarySignerName);
  const activePembinaSignUrl = resolvePembinaSignatureUrl(prefs, secondarySignerName);

  const handleUploadCloudAsset = async (
    field: 'customSignatureUrl' | 'customStampUrl',
    file?: File
  ) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const compressed = await compressStampOrSignatureFile(file, {
        maxDim: field === 'customStampUrl' ? 260 : 340,
        maxChars: field === 'customStampUrl' ? 150000 : 140000,
      });
      const now = Date.now();
      const nextAssets: SharedSchoolAssets = {
        id: 'default',
        ...(assets || {}),
        [field]: compressed,
        updatedAt: now,
      };
      onAssetsUpdated(nextAssets);
      if (field === 'customSignatureUrl') {
        onUpdatePrefs({ includeHeadSign: true });
      } else {
        onUpdatePrefs({ includeStamp: true });
      }
      try {
        await saveCloudSchoolAssets({ [field]: compressed, updatedAt: now });
        showSuccessToast(
          field === 'customStampUrl'
            ? 'Stempel Madrasah berhasil disimpan.'
            : 'TTD Kepala Madrasah berhasil disimpan.'
        );
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          showWarningToast('Kuota Firestore tercapai; aset aktif pada sesi perangkat ini.');
        } else {
          showWarningToast('Gambar dimuat secara lokal; sinkronisasi cloud tertunda.');
        }
      }
    } catch (err) {
      showWarningToast(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleRemoveCloudAsset = async (field: 'customSignatureUrl' | 'customStampUrl') => {
    const label = field === 'customStampUrl' ? 'Stempel Madrasah' : 'TTD Kepala Madrasah';
    const ok = await showConfirmDialog(
      `Hapus ${label}?`,
      `${label} akan dihapus dari aset cetak bersama madrasah.`,
      'Hapus',
      'Batal'
    );
    if (!ok) return;
    const now = Date.now();
    const nextAssets: SharedSchoolAssets = {
      id: 'default',
      ...(assets || {}),
      updatedAt: now,
    };
    delete nextAssets[field];
    onAssetsUpdated(nextAssets);
    try {
      await saveCloudSchoolAssets({ [field]: undefined, updatedAt: now });
      showSuccessToast(`${label} berhasil dihapus.`);
    } catch {
      showWarningToast(`${label} dihapus dari sesi saat ini (cloud tertunda).`);
    }
  };

  const handleUploadPembinaSign = async (file?: File) => {
    if (!file) return;
    setUploadingField('pembinaSign');
    try {
      const compressed = await compressStampOrSignatureFile(file, {
        maxDim: 340,
        maxChars: 130000,
      });
      const nextByName = { ...(prefs.pembinaSignByName || {}) };
      if (pembinaKey) {
        nextByName[pembinaKey] = compressed;
      }
      onUpdatePrefs({
        includePembinaSign: true,
        pembinaSignByName: nextByName,
        pembinaSignUrl: prefs.pembinaSignUrl || compressed,
      });
      showSuccessToast(
        secondarySignerName
          ? `TTD ${secondarySignerName} tersimpan di perangkat ini.`
          : 'TTD Pembina berhasil disimpan.'
      );
    } catch (err) {
      showWarningToast(err instanceof Error ? err.message : 'Gagal memproses gambar TTD.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleRemovePembinaSign = async () => {
    const ok = await showConfirmDialog(
      'Hapus TTD Pembina?',
      `Gambar TTD untuk ${secondarySignerName || 'Pembina'} akan dihapus dari pengaturan perangkat ini.`,
      'Hapus',
      'Batal'
    );
    if (!ok) return;
    const nextByName = { ...(prefs.pembinaSignByName || {}) };
    if (pembinaKey) {
      delete nextByName[pembinaKey];
    }
    const nextDefault =
      !pembinaKey || prefs.pembinaSignUrl === activePembinaSignUrl
        ? undefined
        : prefs.pembinaSignUrl;
    onUpdatePrefs({
      pembinaSignByName: nextByName,
      pembinaSignUrl: nextDefault,
    });
    showSuccessToast('TTD Pembina dihapus.');
  };

  const renderPrecisionSliders = (compactLayout = false) => (
    <div
      className={`grid grid-cols-1 ${
        hasTwoColumns ? 'lg:grid-cols-3' : 'sm:grid-cols-2'
      } gap-3 text-[11px]`}
    >
      {/* Card 1: TTD Kepala Madrasah */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
        <div className="font-extrabold text-emerald-800 flex items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.includeHeadSign}
              onChange={(e) => onUpdatePrefs({ includeHeadSign: e.target.checked })}
              className="w-3.5 h-3.5 accent-emerald-600 rounded cursor-pointer"
            />
            <span>TTD Kepala Madrasah</span>
          </label>
          <span className="font-mono tabular-nums text-[10px] text-slate-600">
            {prefs.headSignScale}% · ({prefs.headSignX}, {prefs.headSignY})
          </span>
        </div>

        <div>
          <div className="flex items-center justify-between text-slate-600 mb-0.5">
            <span>Ukuran TTD</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onUpdatePrefs({ headSignScale: prefs.headSignScale - 8 })}
                className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Perkecil TTD Kepala"
              >
                -
              </button>
              <span className="font-mono tabular-nums font-bold w-10 text-center">
                {prefs.headSignScale}%
              </span>
              <button
                type="button"
                onClick={() => onUpdatePrefs({ headSignScale: prefs.headSignScale + 8 })}
                className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Perbesar TTD Kepala"
              >
                +
              </button>
            </div>
          </div>
          <input
            type="range"
            min={40}
            max={200}
            step={2}
            value={prefs.headSignScale}
            onChange={(e) => onUpdatePrefs({ headSignScale: Number(e.target.value) })}
            className="w-full accent-emerald-600 cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between text-slate-600 mb-0.5">
              <span>Geser X</span>
              <span className="font-mono tabular-nums font-bold">{prefs.headSignX}px</span>
            </div>
            <input
              type="range"
              min={-120}
              max={220}
              value={prefs.headSignX}
              onChange={(e) => onUpdatePrefs({ headSignX: Number(e.target.value) })}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>
          <div>
            <div className="flex justify-between text-slate-600 mb-0.5">
              <span>Geser Y</span>
              <span className="font-mono tabular-nums font-bold">{prefs.headSignY}px</span>
            </div>
            <input
              type="range"
              min={-60}
              max={60}
              value={prefs.headSignY}
              onChange={(e) => onUpdatePrefs({ headSignY: Number(e.target.value) })}
              className="w-full accent-emerald-600 cursor-pointer"
            />
          </div>
        </div>

        {compactLayout && (
          <div className="flex items-center gap-1.5 pt-1">
            <label className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer">
              <Upload className="w-3 h-3" />
              <span>{assets?.customSignatureUrl ? 'Ganti TTD' : 'Unggah TTD'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploadingField !== null}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  handleUploadCloudAsset('customSignatureUrl', f);
                }}
              />
            </label>
          </div>
        )}
      </div>

      {/* Card 2: Stempel Madrasah */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
        <div className="font-extrabold text-blue-800 flex items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.includeStamp}
              onChange={(e) => onUpdatePrefs({ includeStamp: e.target.checked })}
              className="w-3.5 h-3.5 accent-blue-700 rounded cursor-pointer"
            />
            <span>Stempel Madrasah</span>
          </label>
          <span className="font-mono tabular-nums text-[10px] text-slate-600">
            {prefs.stampSize}px · ({prefs.stampX}, {prefs.stampY})
          </span>
        </div>

        <div>
          <div className="flex items-center justify-between text-slate-600 mb-0.5">
            <span>Ukuran Stempel</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onUpdatePrefs({ stampSize: prefs.stampSize - 6 })}
                className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Perkecil Stempel"
              >
                -
              </button>
              <span className="font-mono tabular-nums font-bold w-10 text-center">
                {prefs.stampSize}px
              </span>
              <button
                type="button"
                onClick={() => onUpdatePrefs({ stampSize: prefs.stampSize + 6 })}
                className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Perbesar Stempel"
              >
                +
              </button>
            </div>
          </div>
          <input
            type="range"
            min={40}
            max={170}
            step={2}
            value={prefs.stampSize}
            onChange={(e) => onUpdatePrefs({ stampSize: Number(e.target.value) })}
            className="w-full accent-blue-700 cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="flex justify-between text-slate-600 mb-0.5">
              <span>Geser X</span>
              <span className="font-mono tabular-nums font-bold">{prefs.stampX}px</span>
            </div>
            <input
              type="range"
              min={-120}
              max={220}
              value={prefs.stampX}
              onChange={(e) => onUpdatePrefs({ stampX: Number(e.target.value) })}
              className="w-full accent-blue-700 cursor-pointer"
            />
          </div>
          <div>
            <div className="flex justify-between text-slate-600 mb-0.5">
              <span>Geser Y</span>
              <span className="font-mono tabular-nums font-bold">{prefs.stampY}px</span>
            </div>
            <input
              type="range"
              min={-60}
              max={60}
              value={prefs.stampY}
              onChange={(e) => onUpdatePrefs({ stampY: Number(e.target.value) })}
              className="w-full accent-blue-700 cursor-pointer"
            />
          </div>
        </div>

        {compactLayout && (
          <div className="flex items-center gap-1.5 pt-1">
            <label className="flex-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer">
              <Upload className="w-3 h-3" />
              <span>{assets?.customStampUrl ? 'Ganti Stempel' : 'Unggah Stempel'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploadingField !== null}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  handleUploadCloudAsset('customStampUrl', f);
                }}
              />
            </label>
          </div>
        )}
      </div>

      {/* Card 3: TTD Pembina / Notulis */}
      {hasTwoColumns && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
          <div className="font-extrabold text-teal-800 flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 cursor-pointer truncate">
              <input
                type="checkbox"
                checked={prefs.includePembinaSign}
                onChange={(e) => onUpdatePrefs({ includePembinaSign: e.target.checked })}
                className="w-3.5 h-3.5 accent-teal-600 rounded cursor-pointer shrink-0"
              />
              <span className="truncate">TTD {secondaryRoleLabel}</span>
            </label>
            <span className="font-mono tabular-nums text-[10px] text-slate-600 shrink-0">
              {prefs.pembinaSignScale}% · ({prefs.pembinaSignX}, {prefs.pembinaSignY})
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between text-slate-600 mb-0.5">
              <span>Ukuran TTD</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onUpdatePrefs({ pembinaSignScale: prefs.pembinaSignScale - 8 })}
                  className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  title="Perkecil TTD Pembina"
                >
                  -
                </button>
                <span className="font-mono tabular-nums font-bold w-10 text-center">
                  {prefs.pembinaSignScale}%
                </span>
                <button
                  type="button"
                  onClick={() => onUpdatePrefs({ pembinaSignScale: prefs.pembinaSignScale + 8 })}
                  className="w-5 h-5 rounded bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  title="Perbesar TTD Pembina"
                >
                  +
                </button>
              </div>
            </div>
            <input
              type="range"
              min={40}
              max={200}
              step={2}
              value={prefs.pembinaSignScale}
              onChange={(e) => onUpdatePrefs({ pembinaSignScale: Number(e.target.value) })}
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="flex justify-between text-slate-600 mb-0.5">
                <span>Geser X</span>
                <span className="font-mono tabular-nums font-bold">{prefs.pembinaSignX}px</span>
              </div>
              <input
                type="range"
                min={-120}
                max={220}
                value={prefs.pembinaSignX}
                onChange={(e) => onUpdatePrefs({ pembinaSignX: Number(e.target.value) })}
                className="w-full accent-teal-600 cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-slate-600 mb-0.5">
                <span>Geser Y</span>
                <span className="font-mono tabular-nums font-bold">{prefs.pembinaSignY}px</span>
              </div>
              <input
                type="range"
                min={-60}
                max={60}
                value={prefs.pembinaSignY}
                onChange={(e) => onUpdatePrefs({ pembinaSignY: Number(e.target.value) })}
                className="w-full accent-teal-600 cursor-pointer"
              />
            </div>
          </div>

          {compactLayout && (
            <div className="flex items-center gap-1.5 pt-1">
              <label className="flex-1 px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold text-[10.5px] flex items-center justify-center gap-1 cursor-pointer">
                <Upload className="w-3 h-3" />
                <span>{activePembinaSignUrl ? 'Ganti TTD Pembina' : 'Unggah TTD Pembina'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={uploadingField !== null}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    handleUploadPembinaSign(f);
                  }}
                />
              </label>
              {activePembinaSignUrl && (
                <button
                  type="button"
                  onClick={handleRemovePembinaSign}
                  className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                  title="Hapus TTD Pembina"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-xs print:static print:p-0 print:bg-white"
      onClick={onClose}
    >
      <div
        className={`bg-white rounded-3xl shadow-2xl border border-slate-200 w-full ${
          isLandscape && mode === 'preview' ? 'max-w-[1180px]' : 'max-w-5xl'
        } max-h-[92vh] flex flex-col overflow-hidden print:max-w-none print:max-h-none print:shadow-none print:border-0 print:rounded-none`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar (Hidden on Print) */}
        <div className="print:hidden bg-slate-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Stamp className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm truncate">{docTitle}</h3>
                {isLandscape && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold uppercase tracking-wide shrink-0">
                    A4 Landscape
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300 truncate">
                Posisi &amp; ukuran TTD Kepala, Stempel, dan TTD Pembina tersimpan otomatis di perangkat.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-800 p-1 border border-slate-700">
              <button
                type="button"
                onClick={() => onChangeMode('preview')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'preview'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Pratinjau Dokumen</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('assets')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'assets'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Atur TTD &amp; Stempel</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        {mode === 'preview' ? (
          <div className="flex-1 min-h-0 overflow-y-auto bg-slate-100 p-4 sm:p-6 space-y-4 print:p-0 print:bg-white print:overflow-visible">
            {/* Non-printable Inline Quick Adjustment Panel */}
            <div className="print:hidden bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                  <Move className="w-4 h-4 text-emerald-700" />
                  <span>Pengaturan Posisi &amp; Ukuran TTD / Stempel (Geser Langsung atau Pakai Slider)</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {supportsBlanko && onToggleBlanko && (
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={blankoMode}
                        onChange={(e) => onToggleBlanko(e.target.checked)}
                        className="w-3.5 h-3.5 accent-emerald-600 rounded cursor-pointer"
                      />
                      <span>Mode Blanko</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowInlineControls((v) => !v)}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    {showInlineControls ? 'Sembunyikan Slider' : 'Tampilkan Slider'}
                  </button>
                  <button
                    type="button"
                    onClick={onResetPrefs}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Default</span>
                  </button>
                </div>
              </div>

              {headerExtra && (
                <div className="pt-2 border-t border-slate-100">{headerExtra}</div>
              )}

              {showInlineControls && renderPrecisionSliders(true)}
            </div>

            {/* Scoped Print-Paper Styles */}
            <style>{`
              .ekstra-preview-paper {
                font-family: 'Times New Roman', Times, serif;
                color: #000000;
                font-size: 12px;
                line-height: 1.42;
              }
              .ekstra-preview-paper.is-landscape {
                font-size: 10.5px;
                line-height: 1.22;
              }
              .ekstra-preview-paper .doc-title {
                text-align: center;
                font-weight: 700;
                font-size: 14px;
                text-transform: uppercase;
                letter-spacing: 0.3px;
                margin: 8px 0 4px 0;
              }
              .ekstra-preview-paper.is-landscape .doc-title {
                font-size: 12.5px;
                line-height: 1.2;
                margin: 2px 0 1px 0;
              }
              .ekstra-preview-paper .doc-subtitle {
                text-align: center;
                font-weight: 700;
                font-size: 12px;
                margin: 0 0 10px 0;
              }
              .ekstra-preview-paper.is-landscape .doc-subtitle {
                font-size: 10.5px;
                line-height: 1.2;
                margin: 0 0 4px 0;
              }
              .ekstra-preview-paper table.meta-table {
                width: 100%;
                border-collapse: collapse;
                margin-bottom: 10px;
                font-size: 11.5px;
              }
              .ekstra-preview-paper.is-landscape table.meta-table {
                margin-bottom: 4px;
                font-size: 10px;
                line-height: 1.2;
              }
              .ekstra-preview-paper table.meta-table td {
                padding: 2px 4px;
                vertical-align: top;
              }
              .ekstra-preview-paper.is-landscape table.meta-table td {
                padding: 1px 4px;
              }
              .ekstra-preview-paper table.data-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 11px;
                margin-top: 6px;
              }
              .ekstra-preview-paper table.data-table th,
              .ekstra-preview-paper table.data-table td {
                border: 1px solid #000000;
                padding: 4.5px 6px;
                vertical-align: top;
              }
              .ekstra-preview-paper table.data-table th {
                background: #f1f5f9;
                font-weight: 700;
                text-align: center;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 9.8px;
                line-height: 1.15;
                margin-top: 2px;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table th,
              .ekstra-preview-paper table.ekstra-monthly-landscape-table td {
                border: 1px solid #000000;
                padding: 2.5px 4px;
                vertical-align: middle;
                word-wrap: break-word;
                overflow-wrap: break-word;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table th {
                background: #f1f5f9;
                font-weight: 700;
                text-align: center;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-dense {
                font-size: 8.6px;
                line-height: 1.12;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-dense th,
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-dense td {
                padding: 2px 1.5px;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-compact-rows {
                font-size: 9px;
                line-height: 1.12;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-compact-rows th,
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-compact-rows td {
                padding: 1.5px 3.5px;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-dense.is-compact-rows {
                font-size: 8.3px;
                line-height: 1.1;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-dense.is-compact-rows th,
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-dense.is-compact-rows td {
                padding: 1.2px 1.5px;
              }
              .ekstra-preview-paper table.ekstra-monthly-landscape-table.is-compact-rows td.col-name-singleline {
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
              }
              .ekstra-preview-paper .sk-page {
                font-size: 10.6px;
                line-height: 1.3;
              }
              .ekstra-preview-paper .sk-lampiran-table {
                font-size: 10.4px !important;
              }
              .ekstra-preview-paper .sk-lampiran-table th,
              .ekstra-preview-paper .sk-lampiran-table td {
                padding: 4px 5px !important;
              }
            `}</style>

            {/* A4 Sheet Pages */}
            <div className={`space-y-6 ${isLandscape ? 'overflow-x-auto pb-2' : ''}`}>
              {pages.map((page, pageIdx) => (
                <div
                  key={page.id}
                  className={`ekstra-preview-paper mx-auto w-full bg-white border border-slate-300 shadow-md rounded-xl print:shadow-none print:border-0 print:rounded-none print:p-0 print:break-after-page last:print:break-after-auto ${
                    isLandscape
                      ? 'is-landscape min-w-[920px] max-w-[1062px] px-5 py-4 sm:px-6 sm:py-4'
                      : 'max-w-[794px] px-7 py-6 sm:px-10 sm:py-8'
                  }`}
                >
                  {(pages.length > 1 || isLandscape) && (
                    <div className="print:hidden text-[10px] font-sans font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center justify-between gap-2">
                      <span>
                        {pages.length > 1
                          ? `Halaman ${pageIdx + 1} dari ${pages.length}${
                              page.pageLabel ? ` · ${page.pageLabel}` : ''
                            }`
                          : page.pageLabel
                          ? `${page.pageLabel} · Kertas A4 Landscape (297 × 210 mm)`
                          : 'Pratinjau Kertas A4 Landscape (297 × 210 mm)'}
                      </span>
                      {isLandscape && (
                        <span className="text-emerald-700">Orientasi: Landscape</span>
                      )}
                    </div>
                  )}
                  {page.kopHtml && <div dangerouslySetInnerHTML={{ __html: page.kopHtml }} />}
                  <div dangerouslySetInnerHTML={{ __html: page.bodyHtml }} />
                  {page.signatureSpec && (
                    <EkstraInteractiveSignatureBlock
                      spec={page.signatureSpec}
                      prefs={prefs}
                      assets={assets}
                      onUpdatePrefs={onUpdatePrefs}
                      interactive={true}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* Mode 'assets': Dedicated TTD & Stempel Manager (mirrors TeacherAttendanceTab pattern) */
          <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
            {/* Upload Cards */}
            <div className={`grid grid-cols-1 ${hasTwoColumns ? 'md:grid-cols-3' : 'sm:grid-cols-2'} gap-4`}>
              {/* Upload TTD Kepala */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <PenTool className="w-4 h-4 text-emerald-700" />
                  <span>TTD Kepala Madrasah</span>
                </div>
                <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.includeHeadSign}
                    onChange={(e) => onUpdatePrefs({ includeHeadSign: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                  />
                  <span>Tampilkan TTD Kepala</span>
                </label>
                <div className="h-24 rounded-xl border border-dashed border-slate-300 bg-white flex items-center justify-center p-2 overflow-hidden">
                  {assets?.customSignatureUrl ? (
                    <img
                      src={assets.customSignatureUrl}
                      alt="TTD Kepala"
                      className="max-h-20 max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400 text-center">
                      Belum ada TTD Kepala Madrasah
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingField === 'customSignatureUrl'
                        ? 'Menyimpan...'
                        : assets?.customSignatureUrl
                        ? 'Ganti TTD'
                        : 'Unggah TTD'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        handleUploadCloudAsset('customSignatureUrl', f);
                      }}
                    />
                  </label>
                  {assets?.customSignatureUrl && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCloudAsset('customSignatureUrl')}
                      className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs cursor-pointer"
                      title="Hapus TTD Kepala"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Upload Stempel */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <Stamp className="w-4 h-4 text-blue-700" />
                  <span>Stempel Madrasah</span>
                </div>
                <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.includeStamp}
                    onChange={(e) => onUpdatePrefs({ includeStamp: e.target.checked })}
                    className="w-4 h-4 accent-blue-700 rounded cursor-pointer shrink-0"
                  />
                  <span>Tampilkan Stempel</span>
                </label>
                <div className="h-24 rounded-xl border border-dashed border-slate-300 bg-white flex items-center justify-center p-2 overflow-hidden">
                  {assets?.customStampUrl ? (
                    <img
                      src={assets.customStampUrl}
                      alt="Stempel Madrasah"
                      className="max-h-20 max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400 text-center">
                      Belum ada Stempel Madrasah
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingField === 'customStampUrl'
                        ? 'Menyimpan...'
                        : assets?.customStampUrl
                        ? 'Ganti Stempel'
                        : 'Unggah Stempel'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={uploadingField !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        handleUploadCloudAsset('customStampUrl', f);
                      }}
                    />
                  </label>
                  {assets?.customStampUrl && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCloudAsset('customStampUrl')}
                      className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs cursor-pointer"
                      title="Hapus Stempel"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Upload TTD Pembina / Notulis */}
              {hasTwoColumns && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                    <PenTool className="w-4 h-4 text-teal-700" />
                    <span className="truncate">
                      TTD {secondarySignerName || secondaryRoleLabel}
                    </span>
                  </div>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prefs.includePembinaSign}
                      onChange={(e) => onUpdatePrefs({ includePembinaSign: e.target.checked })}
                      className="w-4 h-4 accent-teal-600 rounded cursor-pointer shrink-0"
                    />
                    <span>Tampilkan TTD Pembina</span>
                  </label>
                  <div className="h-24 rounded-xl border border-dashed border-slate-300 bg-white flex items-center justify-center p-2 overflow-hidden">
                    {activePembinaSignUrl ? (
                      <img
                        src={activePembinaSignUrl}
                        alt="TTD Pembina"
                        className="max-h-20 max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400 text-center">
                        Belum ada TTD {secondarySignerName || 'Pembina'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingField === 'pembinaSign'
                          ? 'Menyimpan...'
                          : activePembinaSignUrl
                          ? 'Ganti TTD'
                          : 'Unggah TTD'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingField !== null}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          handleUploadPembinaSign(f);
                        }}
                      />
                    </label>
                    {activePembinaSignUrl && (
                      <button
                        type="button"
                        onClick={handleRemovePembinaSign}
                        className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs cursor-pointer"
                        title="Hapus TTD Pembina"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Interactive 1:1 Signature Block Preview */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Move className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Atur Posisi &amp; Ukuran Blok Tanda Tangan (Pratinjau 1:1)</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Klik &amp; seret TTD atau Stempel untuk menggeser; tarik titik sudut kanan bawah untuk mengubah ukuran.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onResetPrefs}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Posisi &amp; Ukuran</span>
                </button>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 overflow-x-auto">
                <div className="bg-white border border-slate-200 rounded-xl px-6 py-4 shadow-xs min-w-[540px] max-w-[700px] mx-auto">
                  <EkstraInteractiveSignatureBlock
                    spec={activeSignatureSpec}
                    prefs={prefs}
                    assets={assets}
                    onUpdatePrefs={onUpdatePrefs}
                    interactive={true}
                  />
                </div>
              </div>

              {renderPrecisionSliders(false)}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="print:hidden px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-slate-600 flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              Pengaturan posisi &amp; ukuran otomatis tersimpan dan diterapkan ke seluruh dokumen cetak Ekstrakurikuler.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={onPrintNow}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Sekarang</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
