import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Check, Copy, Download, Link2, MoreHorizontal, X } from 'lucide-react';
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
  { id: '4:5', label: 'Feed', hint: 'Facebook, WhatsApp', size: '2160 × 2700 px' },
  { id: '9:16', label: 'Story', hint: 'Stories, WhatsApp Status', size: '2160 × 3840 px' },
];

type SocialId = 'x' | 'whatsapp' | 'facebook';

interface SocialTarget {
  id: SocialId;
  label: string;
  /** Opens the signed-in app (universal link on phones, compose page on desktop). */
  href: (caption: string, url: string) => string;
  glyph: ReactNode;
}

const SOCIAL_TARGETS: SocialTarget[] = [
  {
    id: 'x',
    label: 'X',
    href: (caption, url) =>
      `https://x.com/intent/post?text=${encodeURIComponent(caption)}&url=${encodeURIComponent(url)}`,
    glyph: (
      <svg viewBox="0 0 24 24" className="w-[40%] h-[40%]" fill="currentColor" aria-hidden="true">
        <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
      </svg>
    ),
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    href: (caption, url) => `https://wa.me/?text=${encodeURIComponent(`${caption} ${url}`)}`,
    glyph: (
      <svg viewBox="0 0 24 24" className="w-[46%] h-[46%]" fill="currentColor" aria-hidden="true">
        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
      </svg>
    ),
  },
  {
    id: 'facebook',
    label: 'Facebook',
    href: (_caption, url) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    glyph: (
      <svg viewBox="0 0 24 24" className="w-[46%] h-[46%]" fill="currentColor" aria-hidden="true">
        <path d="M13.6 22v-8.1h2.7l.4-3.2h-3.1V8.7c0-.9.3-1.6 1.6-1.6h1.7V4.3c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.3H7.5v3.2h2.7V22h3.4Z" />
      </svg>
    ),
  },
];

const GITHUB_REPO = 'https://github.com/acquincy/third-man';

/** Every share tile is the same quiet disc as the dialog's other controls; yellow only on hover. */
const TILE =
  'relative w-12 h-12 shrink-0 rounded-full inline-flex items-center justify-center bg-sunken text-ink-2 border border-line hover:text-signal hover:border-signal/50 hover:bg-raised transition-colors duration-150 active:scale-95 disabled:opacity-40 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

interface DeviceCaps {
  /** Phone or tablet: the system share sheet is how images reach other apps. */
  shareSheet: boolean;
  /** The OS share dialog takes files here (phones, Windows Chrome/Edge, macOS Safari). */
  fileShare: boolean;
  /** iPhone / iPad: downloads go to Files, so saving to Photos needs the sheet. */
  ios: boolean;
}

function detectCaps(): DeviceCaps {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { shareSheet: false, fileShare: false, ios: false };
  }
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  let files = false;
  try {
    files =
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [new File([''], 'probe.png', { type: 'image/png' })] });
  } catch {
    files = false;
  }
  return { shareSheet: files && (touch || ios), fileShare: files, ios: ios && files };
}

export function ExportCardModal({ isOpen, onClose, payload, sharePath }: ExportCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Phones post upright; desktops mostly post wide.
  const [aspect, setAspect] = useState<CardAspectRatio>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? '4:5' : '16:9'
  );
  const [caps] = useState<DeviceCaps>(detectCaps);
  // The finished PNG is kept ready so every tap can act inside the user's
  // gesture; iOS blocks app links and the share sheet after an async wait.
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [rendering, setRendering] = useState(false);
  const [done, setDone] = useState<'link' | 'image' | 'saved' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Set when the browser blocked the compose tab; the next tap opens it plainly.
  // Holds the card whose compose tab was blocked; only that card skips the copy next tap.
  const popupBlocked = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDone(null);
    setNote(null);
  }, [isOpen, payload]);

  const fileName = (() => {
    if (!payload) return 'third-man.png';
    const slug = (s: string) => s.toLowerCase().replace(/\s+/g, '-');
    const base =
      payload.kind === 'profile'
        ? `third-man-${slug(payload.profile.player.lastName)}`
        : `third-man-${slug(payload.playerA.lastName)}-vs-${slug(payload.playerB.lastName)}`;
    return `${base}-${aspect === '16:9' ? 'wide' : aspect === '4:5' ? 'feed' : 'story'}.png`;
  })();

  useEffect(() => {
    if (!isOpen || !payload || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let cancelled = false;
    setRendering(true);

    renderCardToCanvas(canvas, { ...payload, linkText: displayUrl(sharePath) }, aspect)
      .then(
        () =>
          new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png', 1.0))
      )
      .then((blob) => {
        if (cancelled || !blob) return;
        const file = new File([blob], fileName, { type: 'image/png' });
        setImage((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { file, url: URL.createObjectURL(blob) };
        });
      })
      .catch(() => {
        // keep the previous image; the buttons stay usable with it
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
    // fileName follows payload + aspect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, payload, aspect, sharePath]);

  // Release the PNG when the dialog closes.
  useEffect(() => {
    if (isOpen) return;
    setImage((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, [isOpen]);

  // The page behind must not scroll while the dialog is up.
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 2200);
    return () => clearTimeout(t);
  }, [done]);

  if (!isOpen || !payload) return null;

  const shareUrl = absoluteUrl(sharePath);

  // The post text is the result, not a credit line; the link travels separately.
  const caption = (() => {
    if (payload.kind === 'profile') {
      const { player, evaluations, roleGroup } = payload.profile;
      const claim = payload.claim ?? buildClaim(evaluations, roleGroup);
      return claim
        ? `${player.name}: ${claim.kicker.toLowerCase()} ${claim.line} this season.`
        : `${player.name}'s 2026/27 season in numbers.`;
    }
    let a = 0;
    let b = 0;
    for (const r of payload.rows) {
      if (r.winner === 'A') a += 1;
      else if (r.winner === 'B') b += 1;
    }
    // The card carries the score; the post only names the winner.
    if (a === b) return `${payload.playerA.name} vs ${payload.playerB.name}: dead level`;
    return resultHeadline(payload.playerA.name, payload.playerB.name, a, b, payload.rows.length).headline;
  })();

  /** Synchronous so it keeps the tap's permission; resolves true if it landed. */
  const copyImage = (): Promise<boolean> => {
    if (!image || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
      return Promise.resolve(false);
    }
    return navigator.clipboard
      .write([new ClipboardItem({ 'image/png': image.file })])
      .then(() => true)
      .catch(() => false);
  };

  const download = () => {
    if (!image) return;
    const link = document.createElement('a');
    link.href = image.url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const openSheet = (data: ShareData) =>
    navigator.share(data).then(
      () => true,
      () => false // closed without picking
    );

  const handleCopyLink = () => {
    navigator.clipboard
      ?.writeText(shareUrl)
      .then(() => setDone('link'))
      .catch(() => setNote(shareUrl));
  };

  const handleCopyImage = () => {
    copyImage().then((ok) => (ok ? setDone('image') : setNote('Copy is blocked here. Save the image instead.')));
  };

  /** iPhone: the sheet's "Save Image" puts it in Photos. Elsewhere: a normal download. */
  const handleSave = () => {
    if (!image) return;
    if (caps.ios) {
      openSheet({ files: [image.file] }).then((ok) => ok && setDone('saved'));
      return;
    }
    download();
    setDone('saved');
  };

  const handleMore = () => {
    if (!image) return;
    openSheet({ files: [image.file], text: `${caption} ${shareUrl}` });
  };

  /**
   * No network accepts an image through its compose link, and a web page
   * cannot hand a file to one named app. So:
   * - Phones: the system sheet carries the picture, the line and the link to
   *   the app the user taps (X, WhatsApp, Facebook all accept image + text).
   * - Desktop: the picture goes on the clipboard first, then the compose page
   *   (or desktop app) opens, one paste from a finished post. Where the
   *   clipboard refuses images the picture is downloaded instead.
   */
  const handleLinkTarget = (target: SocialTarget, event: MouseEvent<HTMLAnchorElement>) => {
    if (!image) return; // still rendering: plain link
    const text = `${caption} ${shareUrl}`;

    if (caps.shareSheet) {
      event.preventDefault();
      // The sheet goes first: it needs the tap, and some browsers let only one call use it.
      openSheet({ files: [image.file], text });
      if (target.id === 'facebook') {
        // Facebook's app drops shared text; offer the line on the clipboard as a bonus.
        navigator.clipboard
          ?.writeText(text)
          .then(() => setNote('Pick Facebook in the list. The image is attached; the caption is copied, paste it in.'))
          .catch(() => setNote('Pick Facebook in the list. The image is attached; add your caption in the post.'));
      } else {
        setNote(`Pick ${target.label} in the list: the image, the line and the link are attached.`);
      }
      return;
    }

    // This card was already copied on the blocked try: let the link open in this tap.
    if (popupBlocked.current === image.url) {
      popupBlocked.current = null;
      return;
    }

    // Desktop: copy before the new tab takes focus, or the browser refuses the write.
    event.preventDefault();
    const href = target.href(caption, shareUrl);
    const pasteKey = /Mac/.test(navigator.platform) ? '⌘V' : 'Ctrl+V';
    copyImage().then((ok) => {
      if (!ok) download();
      const win = window.open(href, '_blank');
      if (win) win.opener = null;
      else popupBlocked.current = image.url;
      const attach = ok
        ? `Image copied. Press ${pasteKey} in the ${target.label} post to attach it.`
        : `Image saved to your downloads. Attach it to the ${target.label} post.`;
      setNote(win ? attach : `${attach} Your browser blocked the new tab; allow pop-ups or tap ${target.label} again.`);
    });
  };

  const ready = image !== null;
  const format = FORMATS.find((f) => f.id === aspect);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 bg-scrim/70"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Share"
    >
      <div
        className="w-full max-w-5xl max-h-[88dvh] sm:max-h-[92dvh] bg-surface border border-line border-b-0 sm:border-b rounded-t-[20px] sm:rounded-[16px] shadow-[0_16px_48px_rgba(0,0,0,0.55)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between pl-4 pr-3 sm:px-6 py-2.5 sm:py-3.5 border-b border-line">
          <h2 className="text-title font-medium text-ink">Share</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 sm:w-9 sm:h-9 inline-flex items-center justify-center bg-raised sm:bg-transparent border border-line sm:border-transparent text-ink sm:text-ink-3 hover:text-ink hover:bg-raised rounded-full sm:rounded-lg transition-colors duration-150 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            aria-label="Close"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain grid grid-cols-1 lg:grid-cols-12">
          {/* Preview */}
          <div className="lg:col-span-8 p-3 sm:p-6 bg-sunken flex items-center justify-center border-b lg:border-b-0 lg:border-r border-line sm:min-h-[360px]">
            <div
              style={{ aspectRatio: aspect === '16:9' ? '16 / 9' : aspect === '4:5' ? '4 / 5' : '9 / 16' }}
              className={`relative max-w-full ${
                aspect === '16:9' ? 'w-full max-w-[660px]' : 'h-[min(36dvh,300px)] sm:h-[520px]'
              }`}
            >
              {/* Drawn off-screen; the preview is a real image so press-and-hold saves it too. */}
              <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
              {image ? (
                <img
                  src={image.url}
                  alt="Share card preview"
                  className={`block w-full h-full object-contain border border-line rounded-lg transition-opacity duration-150 ${
                    rendering ? 'opacity-60' : 'opacity-100'
                  }`}
                />
              ) : (
                <div className="w-full h-full rounded-lg border border-line bg-raised animate-pulse" />
              )}
            </div>
          </div>

          {/* Controls */}
          <div className="lg:col-span-4 p-4 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col justify-center gap-5 sm:gap-6 bg-surface">
            <div className="space-y-5 sm:space-y-6">
              <div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-sunken border border-line rounded-lg">
                  {FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAspect(f.id)}
                      aria-pressed={aspect === f.id}
                      className={`min-h-[40px] sm:min-h-0 px-2 py-2 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap ${
                        aspect === f.id ? 'bg-raised text-ink' : 'text-ink-3 hover:text-ink'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {SOCIAL_TARGETS.map((target) => (
                    <a
                      key={target.id}
                      href={target.href(caption, shareUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(event) => handleLinkTarget(target, event)}
                      aria-label={`Share to ${target.label}`}
                      title={target.label}
                      className={TILE}
                    >
                      {target.glyph}
                    </a>
                  ))}
                  <a
                    href={GITHUB_REPO}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Third Man on GitHub"
                    title="GitHub"
                    className={TILE}
                  >
                    <svg viewBox="0 0 24 24" className="w-[48%] h-[48%]" fill="currentColor" aria-hidden="true">
                      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                    </svg>
                  </a>
                  {caps.fileShare && (
                    <button
                      type="button"
                      disabled={!ready}
                      onClick={handleMore}
                      aria-label="More sharing options"
                      title="More"
                      className={TILE}
                    >
                      <MoreHorizontal className="w-[46%] h-[46%]" strokeWidth={2} />
                    </button>
                  )}
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={handleSave}
                    className="flex-1 min-w-0 inline-flex items-center justify-center gap-2 h-11 px-4 bg-ink hover:bg-white disabled:opacity-50 text-signal-ink text-body font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                  >
                    {done === 'saved' ? (
                      <Check className="w-[18px] h-[18px]" strokeWidth={2} />
                    ) : (
                      <Download className="w-[18px] h-[18px]" strokeWidth={2} />
                    )}
                    {done === 'saved' ? 'Saved' : caps.ios ? 'Save to Photos' : 'Save image'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    aria-label="Copy link"
                    title={done === 'link' ? 'Link copied' : `Copy link · ${displayUrl(sharePath)}`}
                    className="inline-flex items-center justify-center size-11 shrink-0 bg-surface hover:bg-raised disabled:opacity-50 text-ink border border-line-strong hover:border-line-hover rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                  >
                    {done === 'link' ? (
                      <Check className="w-[18px] h-[18px] text-signal" strokeWidth={2} />
                    ) : (
                      <Link2 className="w-[18px] h-[18px]" strokeWidth={1.75} />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!ready}
                    onClick={handleCopyImage}
                    aria-label="Copy image"
                    title={done === 'image' ? 'Image copied' : 'Copy image'}
                    className="inline-flex items-center justify-center size-11 shrink-0 bg-surface hover:bg-raised disabled:opacity-50 text-ink border border-line-strong hover:border-line-hover rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                  >
                    {done === 'image' ? (
                      <Check className="w-[18px] h-[18px] text-signal" strokeWidth={2} />
                    ) : (
                      <Copy className="w-[18px] h-[18px]" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
                <p role="status" aria-live="polite" className="text-xs text-ink-3 mt-2 leading-snug text-center empty:hidden">
                  {note}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
