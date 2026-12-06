import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, Download, Link2, X } from 'lucide-react';
import {
  renderCardToCanvas,
  type CardAspectRatio,
  type ExportCardPayload,
} from '../lib/cardRenderer';
import { absoluteUrl, displayUrl } from '../lib/playerLinks';
import { buildClaim, resultHeadline } from '../lib/poster';

interface ExportCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  payload: ExportCardPayload | null;
  /** Path that opens exactly this player or matchup, e.g. /vs/a-vs-b. */
  sharePath: string;
}

const FORMATS: Array<{ id: CardAspectRatio; label: string; hint: string; size: string }> = [
  { id: '16:9', label: 'Wide', hint: 'X, link posts', size: '2400 × 1350 px' },
  { id: '4:5', label: 'Feed', hint: 'Instagram, Facebook', size: '2160 × 2700 px' },
  { id: '9:16', label: 'Story', hint: 'Stories, Status, TikTok', size: '2160 × 3840 px' },
];

type SocialId = 'x' | 'instagram' | 'facebook' | 'tiktok' | 'whatsapp';

interface SocialTarget {
  id: SocialId;
  label: string;
  /** Where the user finishes the post once the image is on their clipboard. */
  composeUrl: (text: string) => string;
  icon: ReactNode;
}

const iconProps = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  'aria-hidden': true,
} as const;

const SOCIAL_TARGETS: SocialTarget[] = [
  {
    id: 'x',
    label: 'X',
    composeUrl: (text) => `https://x.com/intent/post?text=${encodeURIComponent(text)}`,
    icon: (
      <svg {...iconProps} fill="currentColor">
        <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
      </svg>
    ),
  },
  {
    id: 'instagram',
    label: 'Instagram',
    composeUrl: () => 'https://www.instagram.com/',
    icon: (
      <svg {...iconProps} fill="none" stroke="currentColor" strokeWidth="1.9">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.4" cy="6.6" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: 'facebook',
    label: 'Facebook',
    composeUrl: () => 'https://www.facebook.com/',
    icon: (
      <svg {...iconProps} fill="currentColor">
        <path d="M13.6 22v-8.1h2.7l.4-3.2h-3.1V8.7c0-.9.3-1.6 1.6-1.6h1.7V4.3c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.5v3.2h2.7V22h3.4Z" />
      </svg>
    ),
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    composeUrl: () => 'https://www.tiktok.com/upload',
    icon: (
      <svg {...iconProps} fill="currentColor">
        <path d="M14 3v11.3a3.2 3.2 0 1 1-3.2-3.2c.3 0 .5 0 .8.1V8.1a6.2 6.2 0 1 0 5.4 6.2V8.8a6.6 6.6 0 0 0 3.6 1.1V6.9A3.9 3.9 0 0 1 16.9 3H14Z" />
      </svg>
    ),
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    composeUrl: (text) => `https://wa.me/?text=${encodeURIComponent(text)}`,
    icon: (
      <svg {...iconProps}>
        <path
          d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path
          d="M8.9 8.3c-.4 2.9 3.3 6.9 6.5 6.7l1-1.4-2-1.2-.8.8c-1.2-.5-2.3-1.6-2.8-2.8l.8-.8-1.2-2-1.5.7Z"
          fill="currentColor"
        />
      </svg>
    ),
  },
];

export function ExportCardModal({ isOpen, onClose, payload, sharePath }: ExportCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Phones post upright; desktops mostly post wide.
  const [aspect, setAspect] = useState<CardAspectRatio>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? '4:5' : '16:9'
  );
  const [linkCopied, setLinkCopied] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !payload) return;
    setCopied(false);
    setDownloaded(false);
    setShareNote(null);
    setLinkCopied(false);
  }, [isOpen, payload]);

  useEffect(() => {
    if (!isOpen || !payload || !canvasRef.current) return;
    let cancelled = false;
    setRendering(true);

    const mergedPayload: ExportCardPayload = {
      ...payload,
      linkText: displayUrl(sharePath),
    };

    renderCardToCanvas(canvasRef.current, mergedPayload, aspect).finally(() => {
      if (!cancelled) setRendering(false);
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, payload, aspect, sharePath]);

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
  const fileName = `${fileSlug}-${aspect === '16:9' ? 'wide' : aspect === '4:5' ? 'feed' : 'story'}.png`;
  const shareUrl = absoluteUrl(sharePath);

  // The post text is the result and the way back, not a credit line.
  const shareText = (() => {
    if (payload.kind === 'profile') {
      const { player, evaluations, roleGroup } = payload.profile;
      const claim = payload.claim ?? buildClaim(evaluations, roleGroup);
      return claim
        ? `${player.name}: ${claim.kicker.toLowerCase()} ${claim.line} this season. ${shareUrl}`
        : `${player.name}'s 2026/27 season in numbers. ${shareUrl}`;
    }
    let a = 0;
    let b = 0;
    for (const r of payload.rows) {
      if (r.winner === 'A') a += 1;
      else if (r.winner === 'B') b += 1;
    }
    const result = resultHeadline(payload.playerA.lastName, payload.playerB.lastName, a, b, payload.rows.length);
    return `${payload.playerA.name} vs ${payload.playerB.name}: ${result.headline}, ${Math.max(a, b)}–${Math.min(a, b)} on stats. Who you got? ${shareUrl}`;
  })();

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2200);
    } catch {
      setShareNote(shareUrl);
    }
  };

  const getBlob = () =>
    new Promise<Blob | null>((resolve) => {
      const canvas = canvasRef.current;
      if (!canvas) return resolve(null);
      canvas.toBlob((b) => resolve(b), 'image/png', 1.0);
    });

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = fileName;
    link.href = canvas.toDataURL('image/png', 1.0);
    link.click();
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2200);
  };

  /** True when the image reached the clipboard; false when it was downloaded instead. */
  const copyImage = async (): Promise<boolean> => {
    try {
      const blob = await getBlob();
      if (blob && navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return true;
      }
    } catch {
      // fall through to download
    }
    handleDownload();
    return false;
  };

  const handleCopyImage = async () => {
    if (await copyImage()) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  /**
   * No social network accepts an image from a plain web link, so sharing is
   * two honest steps: on phones hand the PNG to the system share sheet; on
   * desktop put it on the clipboard and open the network ready to paste.
   */
  const handleShare = async (target: SocialTarget) => {
    const blob = await getBlob();
    if (blob && typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
      const file = new File([blob], fileName, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: shareText, url: shareUrl });
          setShareNote(`Pick ${target.label} in the share sheet to post it.`);
        } catch {
          // user closed the sheet
        }
        return;
      }
    }

    const onClipboard = await copyImage();
    window.open(target.composeUrl(shareText), '_blank', 'noopener,noreferrer');
    setShareNote(
      onClipboard
        ? `Image copied. Paste it into your ${target.label} post.`
        : `Image downloaded. Attach it to your ${target.label} post.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-scrim/70"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Share stat card"
    >
      <div
        className="w-full max-w-5xl max-h-[92dvh] bg-surface border border-line rounded-[16px] shadow-[0_16px_48px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-line">
          <div className="min-w-0 pr-2">
            <h2 className="text-title font-medium text-ink">Share graphic</h2>
            <p className="text-xs text-ink-3 mt-0.5">2× resolution · 2026/27 season</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 sm:w-auto sm:h-auto inline-flex items-center justify-center p-2 text-ink-3 hover:text-ink rounded-lg transition-colors duration-150 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          {/* Canvas Preview Stage */}
          <div className="lg:col-span-8 p-4 sm:p-6 bg-sunken flex flex-col items-center justify-center gap-3 border-b lg:border-b-0 lg:border-r border-line min-h-[240px] sm:min-h-[360px]">
            <div className="relative w-full flex items-center justify-center">
              <canvas
                ref={canvasRef}
                className={`border border-line rounded-lg transition-opacity duration-150 ${
                  rendering ? 'opacity-60' : 'opacity-100'
                } ${
                  aspect === '16:9'
                    ? 'w-full max-w-[660px] h-auto'
                    : 'max-h-[420px] sm:h-[520px] w-auto max-w-full'
                }`}
              />
            </div>

          </div>

          {/* Controls Panel */}
          <div className="lg:col-span-4 p-4 sm:p-6 flex flex-col justify-between gap-6 bg-surface">
            <div className="space-y-6">
              <div>
                <span className="block text-xs font-medium text-ink-3 mb-2">Format</span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-sunken border border-line rounded-lg">
                  {FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAspect(f.id)}
                      aria-pressed={aspect === f.id}
                      className={`min-h-[44px] sm:min-h-0 px-2 py-2 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap ${
                        aspect === f.id ? 'bg-raised text-ink' : 'text-ink-3 hover:text-ink'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-ink-4 mt-2 tabular-nums">
                  {FORMATS.find((f) => f.id === aspect)?.hint} · {FORMATS.find((f) => f.id === aspect)?.size}
                </p>
              </div>

              <div>
                <span className="block text-xs font-medium text-ink-3 mb-2">Share to</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {SOCIAL_TARGETS.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => handleShare(target)}
                      aria-label={`Share to ${target.label}`}
                      title={`Share to ${target.label}`}
                      className="flex flex-col items-center justify-center gap-1.5 h-16 rounded-lg bg-sunken border border-line text-ink-2 hover:text-signal hover:border-signal/50 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                    >
                      {target.icon}
                      <span className="text-meta font-medium leading-none">{target.label}</span>
                    </button>
                  ))}
                </div>
                <p role="status" className="text-xs text-ink-3 mt-2 min-h-[2rem] leading-snug">
                  {shareNote ?? 'Copies the image, then opens the app with the link in the post.'}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-line">
              <button
                type="button"
                onClick={handleCopyLink}
                title={shareUrl}
                className="w-full flex items-center gap-2 h-11 sm:h-10 px-3 bg-sunken hover:bg-raised text-ink border border-line text-xs rounded-lg transition-colors duration-150 min-w-0"
              >
                {linkCopied ? (
                  <Check className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                ) : (
                  <Link2 className="w-4 h-4 shrink-0 text-ink-3" strokeWidth={1.5} />
                )}
                <span className="truncate text-ink-2 flex-1 text-left">
                  {linkCopied ? 'Link copied' : displayUrl(sharePath)}
                </span>
                {!linkCopied && <span className="font-medium shrink-0">Copy link</span>}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="w-full flex items-center justify-center gap-2 h-11 sm:h-10 px-4 bg-ink hover:bg-white text-signal-ink text-xs font-medium rounded-lg transition-colors duration-150 whitespace-nowrap"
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
                    <Check className="w-4 h-4 text-ink" strokeWidth={1.5} />
                    Image copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-ink-3" strokeWidth={1.5} />
                    Copy image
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
