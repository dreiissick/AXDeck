import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeftRight,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Disc3,
  FolderOpen,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Square,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Asset, Pad } from '../types';
import { formatTime } from '../utils/presets';

export type PreviewPlaybackState = {
  padId: number;
  startOffset: number;
  endOffset: number;
  startedAtCtxTime: number;
  speed: number;
};

export type DecodedWaveform = {
  assetId: string;
  duration: number;
  mins: number[];
  maxs: number[];
};

type PadEditorProps = {
  pad: Pad;
  asset: Asset | null;
  lockMode: boolean;
  playingPreview: boolean;
  previewPlayback: PreviewPlaybackState | null;
  getAudioCtxTime: () => number | null;
  waveform: DecodedWaveform | null;
  onClose: () => void;
  onOpenLibrary: () => void;
  onStartMovePad: (id: number) => void;
  onUpdatePad: (id: number, patch: Partial<Pad>) => void;
  onPreview: (fromTime?: number) => void;
  onScrub: (timeSec: number, sliceSeconds?: number) => void;
  onStopAll: () => void;
  onSaveSample: (pad: Pad) => void;
  onClearPad: (id: number) => void;
};

type DragTarget = 'scrub' | 'start' | 'end' | null;

const ZOOM_LEVELS = [1, 2, 4, 8] as const;

export function PadEditor({
  pad,
  asset,
  lockMode,
  playingPreview,
  previewPlayback,
  getAudioCtxTime,
  waveform,
  onClose,
  onOpenLibrary,
  onStartMovePad,
  onUpdatePad,
  onPreview,
  onScrub,
  onStopAll,
  onSaveSample,
  onClearPad,
}: PadEditorProps) {
  const waveTrackRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [viewCenter, setViewCenter] = useState<number>(0);
  const [cursorTime, setCursorTime] = useState<number>(pad.start);
  const [livePlayhead, setLivePlayhead] = useState<number | null>(null);
  const [trackWidth, setTrackWidth] = useState<number>(600);
  const [themeTick, setThemeTick] = useState<number>(0);
  const lastScrubAudioAt = useRef<number>(0);

  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => setThemeTick(t => t + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  const duration = waveform?.duration ?? asset?.duration ?? 0;
  const trimStart = Math.max(
    0,
    Math.min(pad.start, Math.max(0, duration - 0.01))
  );
  const trimEnd = Math.max(
    trimStart + 0.01,
    Math.min(pad.end > 0 ? pad.end : duration, duration)
  );
  const cutLength = Math.max(0, trimEnd - trimStart);

  // Visible zoomed window [viewStart, viewEnd] in seconds
  const viewSpan = duration > 0 ? duration / zoom : 0;
  const rawViewStart =
    zoom === 1 || duration <= 0
      ? 0
      : Math.max(
          0,
          Math.min(duration - viewSpan, viewCenter - viewSpan / 2)
        );
  const viewStart = Number.isFinite(rawViewStart) ? rawViewStart : 0;
  const viewEnd = duration > 0 ? Math.min(duration, viewStart + viewSpan) : 0;

  useEffect(() => {
    const startVal = Math.max(
      0,
      Math.min(pad.start, Math.max(0, duration - 0.01))
    );
    setCursorTime(startVal);
    setZoom(1);
    setViewCenter(duration / 2);
  }, [pad.id, asset?.id, duration]);

  useEffect(() => {
    const el = waveTrackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setTrackWidth(w);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [asset?.id, lockMode]);

  useEffect(() => {
    if (!playingPreview || !previewPlayback || previewPlayback.padId !== pad.id) {
      setLivePlayhead(null);
      return;
    }

    let rafId = 0;
    const tick = () => {
      const ctxNow = getAudioCtxTime();
      if (ctxNow === null) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const elapsedSec =
        Math.max(0, ctxNow - previewPlayback.startedAtCtxTime) *
        previewPlayback.speed;
      const currentPos = Math.min(
        previewPlayback.endOffset,
        previewPlayback.startOffset + elapsedSec
      );
      setLivePlayhead(currentPos);
      if (currentPos < previewPlayback.endOffset) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playingPreview, previewPlayback, pad.id, getAudioCtxTime]);

  const timeToPercent = useCallback(
    (t: number): number => {
      if (viewSpan <= 0) return 0;
      return ((t - viewStart) / viewSpan) * 100;
    },
    [viewStart, viewSpan]
  );

  const timeFromPointer = (clientX: number): number => {
    const el = waveTrackRef.current;
    if (!el || viewSpan <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const innerLeft = rect.left + el.clientLeft;
    const innerWidth = Math.max(1, el.clientWidth);
    const ratio = Math.max(0, Math.min(1, (clientX - innerLeft) / innerWidth));
    const exact = viewStart + ratio * viewSpan;
    return Math.round(exact * 1000) / 1000;
  };

  // Draw sample-accurate Hi-DPI canvas waveform for the active zoomed window
  useEffect(() => {
    const canvas = canvasRef.current;
    const el = waveTrackRef.current;
    if (!canvas || !el || !waveform || duration <= 0) return;

    const width = Math.max(1, el.clientWidth);
    const height = Math.max(1, el.clientHeight);
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const styles = getComputedStyle(document.documentElement);
    const waveBarColor =
      styles.getPropertyValue('--wave-bar').trim() || '#e6e2da';
    const mutedColor =
      styles.getPropertyValue('--ink-muted').trim() || '#a9afb7';
    const hairlineColor =
      styles.getPropertyValue('--border-hairline').trim() ||
      'rgba(255,255,255,0.1)';

    const topPad = 18;
    const botPad = 14;
    const waveHeight = Math.max(20, height - topPad - botPad);
    const centerY = topPad + waveHeight / 2;
    const halfAmp = waveHeight / 2 - 2;

    // Subtle center zero line
    ctx.strokeStyle = hairlineColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(centerY) + 0.5);
    ctx.lineTo(width, Math.round(centerY) + 0.5);
    ctx.stroke();

    // Ruler ticks along the bottom
    const tickCount = width >= 480 ? 8 : 5;
    ctx.fillStyle = mutedColor;
    ctx.font = '500 9px "DM Mono", monospace';
    ctx.textBaseline = 'bottom';
    for (let i = 1; i < tickCount; i++) {
      const ratio = i / tickCount;
      const x = Math.round(ratio * width) + 0.5;
      const t = viewStart + ratio * viewSpan;
      ctx.strokeStyle = hairlineColor;
      ctx.beginPath();
      ctx.moveTo(x, height - 11);
      ctx.lineTo(x, height);
      ctx.stroke();
      ctx.fillText(formatTime(t), x + 3, height - 2);
    }

    // Waveform envelope columns mapped 1:1 to pixels
    const { mins, maxs } = waveform;
    const totalBins = maxs.length;
    if (!totalBins) return;

    const colStep = 2; // crisp 1.5px bars every 2px
    for (let x = 0; x < width; x += colStep) {
      const t0 = viewStart + (x / width) * viewSpan;
      const t1 = viewStart + ((x + colStep) / width) * viewSpan;
      const binStart = Math.max(
        0,
        Math.min(totalBins - 1, Math.floor((t0 / duration) * totalBins))
      );
      const binEnd = Math.max(
        binStart,
        Math.min(totalBins - 1, Math.floor((t1 / duration) * totalBins))
      );

      let colMin = 1;
      let colMax = -1;
      for (let b = binStart; b <= binEnd; b++) {
        if (mins[b] < colMin) colMin = mins[b];
        if (maxs[b] > colMax) colMax = maxs[b];
      }
      if (colMin > colMax) {
        colMin = 0;
        colMax = 0;
      }

      const midT = (t0 + t1) / 2;
      const inCut = midT >= trimStart && midT <= trimEnd;
      ctx.globalAlpha = inCut ? 0.95 : 0.25;
      ctx.fillStyle = waveBarColor;

      const yTop = centerY - Math.max(0.02, colMax) * halfAmp;
      const yBot = centerY - Math.min(-0.02, colMin) * halfAmp;
      const barH = Math.max(2, yBot - yTop);
      ctx.fillRect(x, yTop, 1.5, barH);
    }
    ctx.globalAlpha = 1;
  }, [waveform, duration, viewStart, viewSpan, trimStart, trimEnd, trackWidth, themeTick]);

  const maybeScrubSound = (
    timeSec: number,
    force = false,
    sliceSeconds = 0.16
  ) => {
    const now = performance.now();
    if (force || now - lastScrubAudioAt.current >= 65) {
      lastScrubAudioAt.current = now;
      onScrub(timeSec, sliceSeconds);
    }
  };

  const handleTrackPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!asset || duration <= 0) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const targetEl = event.target as HTMLElement;
    const explicitHandle = targetEl.closest<HTMLElement>('[data-handle]')?.dataset
      .handle as DragTarget | undefined;

    const mode: DragTarget = explicitHandle ?? 'scrub';
    setDragTarget(mode);
    event.currentTarget.setPointerCapture(event.pointerId);

    const t = timeFromPointer(event.clientX);
    if (mode === 'start') {
      const nextStart = Math.max(0, Math.min(t, trimEnd - 0.01));
      setCursorTime(nextStart);
      onUpdatePad(pad.id, { start: nextStart });
      maybeScrubSound(nextStart, true, 0.15);
    } else if (mode === 'end') {
      const nextEnd = Math.min(duration, Math.max(t, trimStart + 0.01));
      setCursorTime(nextEnd);
      onUpdatePad(pad.id, { end: nextEnd });
      maybeScrubSound(Math.max(trimStart, nextEnd - 0.14), true, 0.14);
    } else {
      setCursorTime(t);
      maybeScrubSound(t, true, 0.16);
    }
  };

  const handleTrackPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragTarget || !asset || duration <= 0) return;
    const t = timeFromPointer(event.clientX);
    if (dragTarget === 'start') {
      const nextStart = Math.max(0, Math.min(t, trimEnd - 0.01));
      setCursorTime(nextStart);
      onUpdatePad(pad.id, { start: nextStart });
      maybeScrubSound(nextStart, false, 0.12);
    } else if (dragTarget === 'end') {
      const nextEnd = Math.min(duration, Math.max(t, trimStart + 0.01));
      setCursorTime(nextEnd);
      onUpdatePad(pad.id, { end: nextEnd });
      maybeScrubSound(Math.max(trimStart, nextEnd - 0.12), false, 0.12);
    } else {
      setCursorTime(t);
      maybeScrubSound(t, false, 0.14);
    }
  };

  const handleTrackPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragTarget) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore if capture released */
    }
    setDragTarget(null);
  };

  const changeZoom = (dir: 'in' | 'out') => {
    const idx = ZOOM_LEVELS.indexOf(zoom as (typeof ZOOM_LEVELS)[number]);
    const nextIdx =
      dir === 'in'
        ? Math.min(ZOOM_LEVELS.length - 1, idx + 1)
        : Math.max(0, idx - 1);
    const nextZoom = ZOOM_LEVELS[nextIdx];
    const anchor = livePlayhead ?? cursorTime;
    setViewCenter(anchor);
    setZoom(nextZoom);
  };

  const panView = (dir: 'left' | 'right') => {
    if (zoom <= 1) return;
    const delta = viewSpan * 0.45 * (dir === 'left' ? -1 : 1);
    setViewCenter(current =>
      Math.max(viewSpan / 2, Math.min(duration - viewSpan / 2, current + delta))
    );
  };

  const nudgeStart = (delta: number) => {
    const next = Math.max(0, Math.min(trimEnd - 0.01, trimStart + delta));
    const rounded = Math.round(next * 100) / 100;
    setCursorTime(rounded);
    onUpdatePad(pad.id, { start: rounded });
    onScrub(rounded, 0.16);
  };

  const nudgeEnd = (delta: number) => {
    const next = Math.min(duration, Math.max(trimStart + 0.01, trimEnd + delta));
    const rounded = Math.round(next * 100) / 100;
    setCursorTime(rounded);
    onUpdatePad(pad.id, { end: rounded });
    onScrub(Math.max(trimStart, rounded - 0.15), 0.15);
  };

  const startPct = timeToPercent(trimStart);
  const endPct = timeToPercent(trimEnd);
  const displayPlayhead = livePlayhead ?? cursorTime;
  const playheadPct = timeToPercent(displayPlayhead);

  const clampedWindowStart = Math.max(0, Math.min(100, startPct));
  const clampedWindowEnd = Math.max(0, Math.min(100, endPct));

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="editor-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Pad ${String(pad.id).padStart(2, '0')} sound editor`}
      onClick={onClose}
    >
      <aside
        className={'editor' + (lockMode ? ' performance-editor' : '')}
        onClick={e => e.stopPropagation()}
      >
        <div className="editor-head">
        <div>
          <span className="eyebrow">
            PAD {String(pad.id).padStart(2, '0')} · WAVEFORM &amp; CUT EDITOR
          </span>
          <input
            className="pad-name-input"
            aria-label="Pad label"
            value={pad.name}
            maxLength={28}
            onChange={e =>
              onUpdatePad(pad.id, { name: e.target.value || 'Empty pad' })
            }
            placeholder="Enter pad label"
          />
        </div>
        <div className="editor-head-actions">
          {!lockMode && asset && (
            <button
              type="button"
              className="soft-button"
              onClick={() => onStartMovePad(pad.id)}
              title="Swap this edited pad with another slot without redoing trims"
            >
              <ArrowLeftRight size={14} /> Move pad
            </button>
          )}
          <button
            type="button"
            className="soft-button"
            onClick={onOpenLibrary}
          >
            <FolderOpen size={14} /> {asset ? 'Replace' : 'Choose'}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Close editor"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {asset ? (
        <>
          <div className="wave-panel">
            <div className="wave-meta">
              <span className="wave-meta-times">
                <span>CURSOR {formatTime(displayPlayhead)}</span>
                <b>
                  CUT {formatTime(trimStart)} — {formatTime(trimEnd)}
                </b>
                <i>
                  ({formatTime(cutLength)} / {formatTime(duration)})
                </i>
              </span>
              <div className="wave-zoom-bar" aria-label="Waveform zoom">
                {zoom > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => panView('left')}
                      aria-label="Pan waveform left"
                      title="Pan left"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => panView('right')}
                      aria-label="Pan waveform right"
                      title="Pan right"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => changeZoom('out')}
                  disabled={zoom <= 1}
                  aria-label="Zoom out waveform"
                  title="Zoom out"
                >
                  <ZoomOut size={13} />
                </button>
                <span className="wave-zoom-badge">{zoom}×</span>
                <button
                  type="button"
                  onClick={() => changeZoom('in')}
                  disabled={zoom >= ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
                  aria-label="Zoom in waveform"
                  title="Zoom in for exact cut timing"
                >
                  <ZoomIn size={13} />
                </button>
              </div>
            </div>

            <div
              ref={waveTrackRef}
              className={
                'waveform interactive' + (dragTarget ? ' is-dragging' : '')
              }
              role="slider"
              aria-label="Interactive audio waveform scrubber and trim bar"
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={displayPlayhead}
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              onPointerCancel={handleTrackPointerUp}
            >
              {waveform ? (
                <>
                  <canvas ref={canvasRef} className="wave-canvas" />

                  <div
                    className="wave-shade wave-shade-left"
                    style={{ width: `${clampedWindowStart}%` }}
                    aria-hidden="true"
                  />
                  <div
                    className="wave-shade wave-shade-right"
                    style={{
                      width: `${Math.max(0, 100 - clampedWindowEnd)}%`,
                    }}
                    aria-hidden="true"
                  />

                  <div
                    className="wave-cut-window"
                    style={{
                      left: `${clampedWindowStart}%`,
                      width: `${Math.max(0, clampedWindowEnd - clampedWindowStart)}%`,
                    }}
                    aria-hidden="true"
                  />

                  {playheadPct >= 0 && playheadPct <= 100 && (
                    <div
                      className={
                        'wave-playhead' + (playingPreview ? ' live' : '')
                      }
                      style={{ left: `${playheadPct}%` }}
                      aria-hidden="true"
                    >
                      <span
                        className={
                          'wave-playhead-badge' +
                          (playheadPct > 78 ? ' flip-left' : '')
                        }
                      >
                        {formatTime(displayPlayhead)}
                      </span>
                    </div>
                  )}

                  {startPct >= -2 && startPct <= 102 && (
                    <div
                      className="wave-handle wave-handle-start"
                      data-handle="start"
                      style={{ left: `${Math.max(0, Math.min(100, startPct))}%` }}
                      title={`Drag to set cut IN (${formatTime(trimStart)})`}
                    >
                      <span
                        className={
                          'wave-handle-tab' +
                          (startPct > 86 ? ' flip-left' : '')
                        }
                      >
                        IN
                      </span>
                    </div>
                  )}

                  {endPct >= -2 && endPct <= 102 && (
                    <div
                      className="wave-handle wave-handle-end"
                      data-handle="end"
                      style={{ left: `${Math.max(0, Math.min(100, endPct))}%` }}
                      title={`Drag to set cut OUT (${formatTime(trimEnd)})`}
                    >
                      <span
                        className={
                          'wave-handle-tab' + (endPct < 14 ? ' flip-right' : '')
                        }
                      >
                        OUT
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="wave-loading">Decoding waveform…</div>
              )}
            </div>

            <div className="trim-toolbar">
              <div className="trim-transport-group">
                <button
                  type="button"
                  className="preview-button"
                  onClick={() => (playingPreview ? onStopAll() : onPreview())}
                >
                  {playingPreview ? (
                    <Square size={13} fill="currentColor" />
                  ) : (
                    <Play size={13} fill="currentColor" />
                  )}
                  {playingPreview ? 'Stop' : 'Play cut'}
                </button>
                <button
                  type="button"
                  className="soft-button compact-btn"
                  onClick={() => onPreview(cursorTime)}
                  title="Listen starting from the scrubbed waveform cursor"
                >
                  <Play size={12} /> From cursor
                </button>
                <button
                  type="button"
                  className="soft-button compact-btn"
                  onClick={() => {
                    const nextStart = Math.max(
                      0,
                      Math.min(cursorTime, trimEnd - 0.01)
                    );
                    onUpdatePad(pad.id, {
                      start: Math.round(nextStart * 100) / 100,
                    });
                  }}
                  title="Set cut IN point to the current waveform cursor"
                >
                  <Scissors size={12} /> Set IN
                </button>
                <button
                  type="button"
                  className="soft-button compact-btn"
                  onClick={() => {
                    const nextEnd = Math.min(
                      duration,
                      Math.max(cursorTime, trimStart + 0.01)
                    );
                    onUpdatePad(pad.id, {
                      end: Math.round(nextEnd * 100) / 100,
                    });
                  }}
                  title="Set cut OUT point to the current waveform cursor"
                >
                  <Scissors size={12} /> Set OUT
                </button>
              </div>

              <div className="trim-numeric-group">
                <div className="nudge-input-group">
                  <span className="nudge-label">IN</span>
                  <button
                    type="button"
                    className="nudge-btn"
                    onClick={() => nudgeStart(-0.02)}
                    aria-label="Nudge IN earlier by 0.02s"
                  >
                    <Minus size={11} />
                  </button>
                  <input
                    aria-label="Cut start time in seconds"
                    type="number"
                    min="0"
                    max={Math.max(0, trimEnd - 0.01)}
                    step="0.01"
                    value={Number(trimStart.toFixed(2))}
                    onChange={e =>
                      onUpdatePad(pad.id, {
                        start: Math.max(
                          0,
                          Math.min(Number(e.target.value) || 0, trimEnd - 0.01)
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    className="nudge-btn"
                    onClick={() => nudgeStart(0.02)}
                    aria-label="Nudge IN later by 0.02s"
                  >
                    <Plus size={11} />
                  </button>
                </div>

                <div className="nudge-input-group">
                  <span className="nudge-label">OUT</span>
                  <button
                    type="button"
                    className="nudge-btn"
                    onClick={() => nudgeEnd(-0.02)}
                    aria-label="Nudge OUT earlier by 0.02s"
                  >
                    <Minus size={11} />
                  </button>
                  <input
                    aria-label="Cut end time in seconds"
                    type="number"
                    min={trimStart + 0.01}
                    max={duration}
                    step="0.01"
                    value={Number(trimEnd.toFixed(2))}
                    onChange={e =>
                      onUpdatePad(pad.id, {
                        end: Math.min(
                          duration,
                          Math.max(
                            Number(e.target.value) || duration,
                            trimStart + 0.01
                          )
                        ),
                      })
                    }
                  />
                  <button
                    type="button"
                    className="nudge-btn"
                    onClick={() => nudgeEnd(0.02)}
                    aria-label="Nudge OUT later by 0.02s"
                  >
                    <Plus size={11} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="editor-controls">
            <div className="control-block">
              <div className="control-title">
                <span>PAD VOLUME</span>
                <strong>{pad.volume}%</strong>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={pad.volume}
                onChange={e =>
                  onUpdatePad(pad.id, { volume: Number(e.target.value) })
                }
              />
            </div>
            <div className="control-row">
              <label>
                PLAYBACK MODE
                <select
                  value={pad.mode}
                  onChange={e =>
                    onUpdatePad(pad.id, {
                      mode: e.target.value as Pad['mode'],
                    })
                  }
                >
                  <option value="one-shot">One shot</option>
                  <option value="loop">Loop</option>
                  <option value="toggle">Toggle</option>
                </select>
              </label>
              <label>
                SPEED
                <select
                  value={pad.speed}
                  onChange={e =>
                    onUpdatePad(pad.id, { speed: Number(e.target.value) })
                  }
                >
                  <option value=".75">0.75×</option>
                  <option value=".9">0.9×</option>
                  <option value="1">1.0×</option>
                  <option value="1.1">1.1×</option>
                  <option value="1.25">1.25×</option>
                  <option value="1.5">1.5×</option>
                </select>
              </label>
            </div>
            <div className="editor-actions">
              <button
                type="button"
                className="soft-button"
                onClick={() => onSaveSample(pad)}
                title="Save this pad's name and exact IN/OUT cut to Library Samples"
              >
                <BookmarkPlus size={13} /> Save sample
              </button>
              <button
                type="button"
                className="soft-button"
                onClick={() => {
                  setCursorTime(0);
                  onUpdatePad(pad.id, {
                    name: asset.name,
                    start: 0,
                    end: duration,
                    volume: 80,
                    mode: 'one-shot',
                    speed: 1,
                  });
                }}
              >
                <RotateCcw size={13} /> Reset
              </button>
              <button
                type="button"
                className="soft-button danger"
                onClick={() => onClearPad(pad.id)}
              >
                <Trash2 size={13} /> Clear pad
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="empty-editor">
          <Disc3 size={28} />
          <p>This pad has no sound assigned.</p>
          <button type="button" className="dark-button" onClick={onOpenLibrary}>
            <Plus size={15} /> Choose audio
          </button>
        </div>
      )}
      </aside>
    </div>
  );
}
