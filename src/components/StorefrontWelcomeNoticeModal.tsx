import { ArrowRight, Gift, Snowflake, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect } from 'react';

export interface StorefrontNoticeContent {
  storeName: string;
  badge: string;
  title: string;
  message: string;
  highlight: string;
  ctaLabel: string;
  ctaTarget: string;
  newYearAtmosphere?: boolean;
}

interface StorefrontNoticeCardProps {
  content: StorefrontNoticeContent;
  previewMode?: boolean;
  onAction?: () => void;
  onClose?: () => void;
}

export function StorefrontNoticeCard({
  content,
  previewMode = false,
  onAction,
  onClose,
}: StorefrontNoticeCardProps) {
  const showFestive = content.newYearAtmosphere !== false;
  const badgeText = content.badge.trim() || 'YENİ İL KAMPANİYASI';
  const titleText =
    content.title.trim() || 'Yeni İliniz Mübarək! Bayram Endirimləri Başladı';
  const messageText = content.message.trim();
  const highlightText = content.highlight.trim();
  const rawCta = content.ctaLabel.trim();
  const ctaText = rawCta.toLowerCase() === 'endirimlərə bax' ? '' : rawCta;

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#0F172A] shadow-2xl shadow-slate-950/25">
      {/* Architectural Festive Cobalt-Midnight Banner */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#0B1B3F] via-[#13295C] to-[#1A3980] px-6 pt-6 pb-6 sm:px-7 sm:pt-7 sm:pb-7 text-white">
        {/* Subtle Architectural Geometric Vector Lines */}
        <svg
          viewBox="0 0 540 200"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
          preserveAspectRatio="xMidYMid slice"
        >
          <circle cx="468" cy="36" r="108" stroke="url(#noticeGlowRing)" strokeWidth="1" />
          <circle cx="468" cy="36" r="68" stroke="url(#noticeGlowRing)" strokeWidth="1" strokeDasharray="3 5" />
          <path d="M0 176H540" stroke="white" strokeOpacity="0.08" strokeWidth="1" />
          <path d="M40 0V200" stroke="white" strokeOpacity="0.06" strokeWidth="1" />
          {showFestive ? (
            <>
              <g transform="translate(442 18)" opacity="0.85">
                <path
                  d="M26 4V48M6.95 15L45.05 37M45.05 15L6.95 37"
                  stroke="#FCD34D"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M21 9.5L26 14.5L31 9.5M21 42.5L26 37.5L31 42.5M10.5 21.5L16.5 19.5L15 13.5M41.5 30.5L35.5 32.5L37 38.5M37 13.5L35.5 19.5L41.5 21.5M15 38.5L16.5 32.5L10.5 30.5"
                  stroke="#FEF3C7"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="26" cy="26" r="2.6" fill="#FDE68A" />
              </g>
              <g transform="translate(382 94)" opacity="0.45">
                <path
                  d="M12 2V22M3.34 7L20.66 17M20.66 7L3.34 17"
                  stroke="#93C5FD"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
              </g>
              <circle cx="348" cy="38" r="1.5" fill="#FDE68A" />
              <circle cx="412" cy="144" r="1.5" fill="#BAE6FD" />
              <circle cx="496" cy="122" r="2" fill="#FDE68A" />
            </>
          ) : null}
          <defs>
            <linearGradient id="noticeGlowRing" x1="360" y1="-40" x2="540" y2="140" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FCD34D" stopOpacity="0.5" />
              <stop offset="1" stopColor="#60A5FA" stopOpacity="0.1" />
            </linearGradient>
          </defs>
        </svg>

        {/* Subtle Coral & Gold Top Hairline */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#E14D2A] via-[#F59E0B] to-[#38BDF8]"
        />

        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-2.5">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#FCD34D]">
              <Snowflake className="h-3.5 w-3.5 shrink-0 text-[#FCD34D]" />
              <span className="truncate">{badgeText}</span>
              <span aria-hidden="true" className="text-white/35">
                /
              </span>
              <span className="text-sky-200/90 truncate">{content.storeName}</span>
            </div>

            <h2
              id={previewMode ? undefined : 'welcome-notice-title'}
              className="font-display text-xl sm:text-2xl font-extrabold tracking-tight leading-snug text-white text-balance pr-2"
            >
              {titleText}
            </h2>
          </div>

          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Bildirişi bağla"
              className="shrink-0 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Crisp Dual-Theme Content Body */}
      <div className="p-6 sm:p-7 space-y-5">
        {messageText ? (
          <p className="text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            {messageText}
          </p>
        ) : null}

        {highlightText ? (
          <div className="flex items-start gap-3 rounded-xl border border-sky-200/80 dark:border-sky-800/70 bg-gradient-to-r from-[#F0F7FF] via-[#FFF6F2] to-[#FFFBEB] dark:from-[#162344] dark:via-[#221927] dark:to-[#1D2234] px-4 py-3.5">
            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E14D2A]/12 dark:bg-[#E14D2A]/20 text-[#E14D2A] dark:text-[#FF7A59]">
              <Gift className="h-4 w-4" />
            </span>
            <p className="text-xs sm:text-[13px] font-semibold leading-relaxed text-[#0D1A30] dark:text-slate-100">
              {highlightText}
            </p>
          </div>
        ) : null}

        {ctaText ? (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#0D1A30] dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                Bağla
              </button>
            ) : (
              <span className="text-[11px] font-medium text-slate-400">
                İlk girişdə ziyarətçiyə görünür
              </span>
            )}

            <button
              type="button"
              onClick={onAction}
              className="group inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#E14D2A] hover:bg-[#C93E1D] px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E14D2A] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0F172A] cursor-pointer"
            >
              <span>{ctaText}</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-end pt-1">
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#172554] hover:bg-[#1E3A8A] dark:bg-[#165DFF] dark:hover:bg-[#2B6EFF] px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#165DFF] cursor-pointer"
              >
                Bağla
              </button>
            ) : (
              <span className="text-[11px] font-medium text-slate-400">
                İlk girişdə ziyarətçiyə görünür
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface StorefrontWelcomeNoticeModalProps {
  open: boolean;
  content: StorefrontNoticeContent;
  onAction: () => void;
  onClose: () => void;
}

export function StorefrontWelcomeNoticeModal({
  open,
  content,
  onAction,
  onClose,
}: StorefrontWelcomeNoticeModalProps) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="welcome-notice-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-950/60 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.94, y: 18 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 12 }
            }
            transition={{
              duration: prefersReducedMotion ? 0 : 0.28,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="w-full max-w-[540px]"
            onClick={(e) => e.stopPropagation()}
          >
            <StorefrontNoticeCard
              content={content}
              onAction={onAction}
              onClose={onClose}
            />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
