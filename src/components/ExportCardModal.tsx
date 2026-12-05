import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Grid, X } from 'lucide-react';
import {
  renderCardToCanvas,
  type CardAspectRatio,
  type ExportCardPayload,
} from '../lib/cardRenderer';

interface ExportCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  payload: ExportCardPayload | null;
}

export function ExportCardModal({ isOpen, onClose, payload }: ExportCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [aspect, setAspect] = useState<CardAspectRatio>('16:9');
  const [customHeadline, setCustomHeadline] = useState('');
  const [showGridTexture, setShowGridTexture] = useState(true);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    if (!isOpen || !payload) return;
    setCustomHeadline(
      payload.kind === 'profile'
        ? `PLAYER PROFILE · ${payload.profile.roleGroup} PROFILE`
        : 'VS · HEAD-TO-HEAD COMPARISON'
    );
    setCopied(false);
    setDownloaded(false);
  }, [isOpen, payload]);

  useEffect(() => {
    if (!isOpen || !payload || !canvasRef.current) return;
    let cancelled = false;
    setRendering(true);

    const mergedPayload: ExportCardPayload = {
      ...payload,
      customHeadline,
      showGridTexture,
    };

    renderCardToCanvas(canvasRef.current, mergedPayload, aspect).finally(() => {
      if (!cancelled) setRendering(false);
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, payload, aspect, customHeadline, showGridTexture]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen || !payload) return null;

  const fileSlug =
    payload.kind === 'profile'
      ? `third-man-${payload.profile.player.lastName.toLowerCase().replace(/\s+/g, '-')}-profile`
      : `third-man-${payload.playerA.lastName.toLowerCase().replace(/\s+/g, '-')}-vs-${payload.playerB.lastName.toLowerCase().replace(/\s+/g, '-')}`;

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${fileSlug}-${aspect === '16:9' ? 'landscape' : 'portrait'}.png`;
    link.href = canvas.toDataURL('image/png', 1.0);
    link.click();
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2200);
  };

  const handleCopyImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png', 1.0)
      );
      if (blob && navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopied(true);
        setTimeout(() => setCopied(false), 2200);
      } else {
        handleDownload();
      }
    } catch {
      handleDownload();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-scrim/85"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Export PNG stat card"
    >
      <div
        className="w-full max-w-5xl max-h-[92dvh] bg-surface border border-line rounded-2xl shadow-[0_16px_48px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-line">
          <div className="min-w-0 pr-2">
            <h2 className="font-editorial text-lg sm:text-xl font-medium text-ink">
              Export Graphic for X
            </h2>
            <p className="text-xs text-ink-3 mt-0.5">
              2× resolution · 2026/27 season
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 sm:w-auto sm:h-auto inline-flex items-center justify-center p-2 text-ink-3 hover:text-ink rounded-lg transition-colors duration-150 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            aria-label="Close export studio"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Canvas Preview Stage */}
          <div className="lg:col-span-8 p-4 sm:p-6 bg-sunken flex items-center justify-center border-b lg:border-b-0 lg:border-r border-line min-h-[240px] sm:min-h-[360px]">
            <div className="relative w-full flex items-center justify-center">
              <canvas
                ref={canvasRef}
                className={`border border-line rounded-lg transition-opacity duration-150 ${
                  rendering ? 'opacity-60' : 'opacity-100'
                } ${
                  aspect === '16:9'
                    ? 'w-full max-w-[660px] h-auto'
                    : 'max-h-[420px] sm:h-[480px] w-auto max-w-full'
                }`}
              />
            </div>
          </div>

          {/* Controls Panel */}
          <div className="lg:col-span-4 p-4 sm:p-6 flex flex-col justify-between gap-6 bg-surface">
            <div className="space-y-6">
              <div>
                <label className="block text-xs font-medium text-ink-3 mb-2">
                  Format
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-sunken border border-line rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAspect('16:9')}
                    className={`min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap ${
                      aspect === '16:9'
                        ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'text-ink-3 hover:text-ink'
                    }`}
                  >
                    16:9 Landscape
                  </button>
                  <button
                    type="button"
                    onClick={() => setAspect('4:5')}
                    className={`min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap ${
                      aspect === '4:5'
                        ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'text-ink-3 hover:text-ink'
                    }`}
                  >
                    4:5 Portrait
                  </button>
                </div>
                <p className="font-mono text-xs text-ink-4 mt-2 tabular-nums">
                  Output: {aspect === '16:9' ? '2400 × 1350 px' : '2160 × 2700 px'} PNG
                </p>
              </div>

              <div>
                <label
                  htmlFor="card-kicker-input"
                  className="block text-xs font-medium text-ink-3 mb-2"
                >
                  Caption
                </label>
                <input
                  id="card-kicker-input"
                  type="text"
                  value={customHeadline}
                  onChange={(e) => setCustomHeadline(e.target.value)}
                  maxLength={54}
                  placeholder="Custom editorial kicker"
                  className="w-full h-11 sm:h-9 px-3 bg-sunken border border-line focus:border-signal rounded-lg text-base sm:text-xs font-mono text-ink placeholder-ink-4 focus:outline-none transition-colors duration-150"
                />
              </div>

              <div className="flex items-center justify-between py-3 border-y border-line">
                <span className="flex items-center gap-2 text-xs text-ink">
                  <Grid className="w-4 h-4 text-ink-3" strokeWidth={1.5} />
                  Grid
                </span>
                <button
                  type="button"
                  onClick={() => setShowGridTexture((v) => !v)}
                  className={`min-h-[44px] sm:min-h-0 px-4 sm:px-3 py-1 text-xs font-mono rounded-lg border transition-colors duration-150 ${
                    showGridTexture
                      ? 'border-signal/60 text-signal bg-signal/12'
                      : 'border-line text-ink-3 bg-sunken'
                  }`}
                >
                  {showGridTexture ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-line">
              <button
                type="button"
                onClick={handleDownload}
                className="w-full flex items-center justify-center gap-2 h-11 sm:h-10 px-4 bg-signal hover:bg-signal-hover text-signal-ink text-xs font-medium rounded-lg transition-colors duration-150 whitespace-nowrap"
              >
                {downloaded ? (
                  <>
                    <Check className="w-4 h-4" strokeWidth={1.5} />
                    Saved PNG
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" strokeWidth={1.5} />
                    Download PNG
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleCopyImage}
                className="w-full flex items-center justify-center gap-2 h-11 sm:h-10 px-4 bg-raised hover:bg-hover text-ink border border-line text-xs font-medium rounded-lg transition-colors duration-150 whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-signal" strokeWidth={1.5} />
                    Copied to Clipboard
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-ink-3" strokeWidth={1.5} />
                    Copy Image to Clipboard
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
