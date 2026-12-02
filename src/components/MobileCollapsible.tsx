import React, { useState, useEffect } from 'react';
import { Layers, X } from 'lucide-react';

interface MobileCollapsibleProps {
  title: React.ReactNode;
  summary?: React.ReactNode;
  icon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  /** Kept for backwards compatibility; popups never auto-open on arrival unless controlled */
  defaultOpen?: boolean;
  /** If true, renders inline on mobile instead of a popup (e.g., when a board is the primary view) */
  inlineWhen?: boolean;
  /** If true, on desktop (alwaysOpenOn) renders children directly without an extra outer card/header */
  bareDesktop?: boolean;
  /** Optional custom label for the mobile popup trigger button (defaults to "Apri") */
  triggerLabel?: string;
  /** If true, renders a compact 2-column dock tile on mobile instead of a wide full-row banner */
  compactMobileTrigger?: boolean;
  /** Controlled mode (optional) */
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  /** Breakpoint at which the panel is rendered inline on desktop (default 'lg'; 'never' uses popup everywhere) */
  alwaysOpenOn?: 'md' | 'lg' | 'xl' | 'never';
  className?: string;
  headerClassName?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

const BREAKPOINT_CLASSES: Record<
  'md' | 'lg' | 'xl' | 'never',
  { mobileOnly: string; desktopOnly: string }
> = {
  md: { mobileOnly: 'md:hidden', desktopOnly: 'hidden md:block' },
  lg: { mobileOnly: 'lg:hidden', desktopOnly: 'hidden lg:block' },
  xl: { mobileOnly: 'xl:hidden', desktopOnly: 'hidden xl:block' },
  never: { mobileOnly: 'block', desktopOnly: 'hidden' },
};

export const MobileCollapsible: React.FC<MobileCollapsibleProps> = ({
  title,
  summary,
  icon,
  rightSlot,
  inlineWhen = false,
  bareDesktop = false,
  triggerLabel = 'Apri',
  compactMobileTrigger = false,
  open,
  onOpenChange,
  alwaysOpenOn = 'lg',
  className = 'rounded-xl bg-[#161c18] border border-stone-800',
  headerClassName = '',
  bodyClassName = 'px-3.5 pb-3.5 sm:px-5 sm:pb-5',
  children,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const isOpen = open !== undefined ? open : internalOpen;

  const setPopupOpen = (next: boolean) => {
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (open === undefined) setInternalOpen(false);
        onOpenChange?.(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, open, onOpenChange]);

  const bp = BREAKPOINT_CLASSES[alwaysOpenOn];

  // If inlineWhen is active (e.g., Tabelloniere in Tombola with 0 personal cards), render directly inline
  if (inlineWhen) {
    return (
      <div className={className}>
        <div
          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-5 sm:py-3.5 ${headerClassName}`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {icon && <span className="shrink-0">{icon}</span>}
            <div className="text-sm sm:text-base font-display font-bold text-stone-100 truncate">
              {title}
            </div>
          </div>
          {rightSlot && <div className="shrink-0">{rightSlot}</div>}
        </div>
        <div className={bodyClassName}>{children}</div>
      </div>
    );
  }

  return (
    <>
      {/* 1. MOBILE / POPUP TRIGGER BUTTON (App-style button that opens popup modal) */}
      <div className={`${bp.mobileOnly} ${className}`}>
        {compactMobileTrigger ? (
          <button
            type="button"
            onClick={() => setPopupOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 min-h-[54px] text-left transition-transform active:scale-[0.98] cursor-pointer ${headerClassName}`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {icon ? (
                <span className="w-8 h-8 rounded-lg bg-black/40 border border-stone-700/80 flex items-center justify-center shrink-0">
                  {icon}
                </span>
              ) : (
                <span className="w-8 h-8 rounded-lg bg-black/40 border border-stone-700/80 flex items-center justify-center text-amber-400 shrink-0">
                  <Layers className="w-4 h-4" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-display font-bold text-stone-100 truncate leading-tight">
                  {title}
                </div>
                {summary ? (
                  <div className="text-[10px] text-stone-400 truncate mt-0.5 leading-tight">
                    {summary}
                  </div>
                ) : (
                  <div className="text-[10px] text-amber-300/90 font-semibold truncate mt-0.5 leading-tight">
                    {triggerLabel}
                  </div>
                )}
              </div>
            </div>
            {rightSlot ? (
              <div className="shrink-0">{rightSlot}</div>
            ) : (
              <span className="px-1.5 py-0.5 rounded-md bg-stone-900/90 border border-amber-500/35 text-[10px] font-semibold text-amber-300 shrink-0">
                {triggerLabel}
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setPopupOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 min-h-[50px] text-left transition-transform active:scale-[0.99] cursor-pointer ${headerClassName}`}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {icon ? (
                <span className="w-8 h-8 rounded-lg bg-black/35 border border-stone-700/80 flex items-center justify-center shrink-0">
                  {icon}
                </span>
              ) : (
                <span className="w-8 h-8 rounded-lg bg-black/35 border border-stone-700/80 flex items-center justify-center text-amber-400 shrink-0">
                  <Layers className="w-4 h-4" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs sm:text-sm font-display font-bold text-stone-100 truncate">
                  {title}
                </div>
                {summary && (
                  <div className="text-[11px] text-stone-400 truncate mt-0.5">
                    {summary}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {rightSlot && <div className="shrink-0">{rightSlot}</div>}
              <span className="px-2.5 py-1 rounded-lg bg-stone-900/90 border border-amber-500/40 text-[11px] font-semibold text-amber-300 whitespace-nowrap">
                {triggerLabel}
              </span>
            </div>
          </button>
        )}
      </div>

      {/* 2. POPUP MODAL / BOTTOM SHEET (Visible when triggered on mobile or when alwaysOpenOn="never") */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPopupOpen(false)}
        >
          <div
            className="animate-sheet-up w-full sm:max-w-xl max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#161c18] border-t sm:border border-stone-700 shadow-2xl flex flex-col overflow-hidden pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Swipeable Mobile Bottom-Sheet Top Zone (Grab Handle + Header) */}
            <div
              onTouchStart={(e) => setTouchStartY(e.touches[0]?.clientY ?? null)}
              onTouchEnd={(e) => {
                if (touchStartY !== null) {
                  const endY = e.changedTouches[0]?.clientY ?? touchStartY;
                  if (endY - touchStartY > 42) {
                    setPopupOpen(false);
                  }
                }
                setTouchStartY(null);
              }}
              className="bg-[#121714] border-b border-stone-800 shrink-0 select-none"
            >
              {/* Mobile Bottom-Sheet Grab Handle */}
              <div className="w-11 h-1.5 bg-stone-600/80 rounded-full mx-auto mt-2.5 sm:hidden" />

              {/* Popup Header */}
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {icon && <span className="shrink-0">{icon}</span>}
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-display font-bold text-stone-100 truncate">
                      {title}
                    </div>
                    {summary && (
                      <div className="text-[11px] text-stone-400 truncate mt-0.5">
                        {summary}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {rightSlot && <div className="shrink-0">{rightSlot}</div>}
                  <button
                    type="button"
                    onClick={() => setPopupOpen(false)}
                    className="inline-flex items-center gap-1 px-3 min-h-[40px] rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200 transition-colors cursor-pointer"
                    aria-label="Chiudi finestra"
                  >
                    <X className="w-4 h-4" />
                    <span>Chiudi</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Scrollable Popup Content */}
            <div className="p-4 overflow-y-auto flex-1 space-y-3">
              {children}
            </div>
          </div>
        </div>
      )}

      {/* 3. DESKTOP INLINE CARD (Preserves full multi-column desktop dashboard layout) */}
      {alwaysOpenOn !== 'never' && (
        bareDesktop ? (
          <div className={bp.desktopOnly}>{children}</div>
        ) : (
          <div className={`${bp.desktopOnly} ${className}`}>
            <div
              className={`flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-5 sm:py-3.5 ${headerClassName}`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {icon && <span className="shrink-0">{icon}</span>}
                <div className="text-sm sm:text-base font-display font-bold text-stone-100 truncate">
                  {title}
                </div>
              </div>
              {rightSlot && <div className="shrink-0">{rightSlot}</div>}
            </div>
            <div className={bodyClassName}>{children}</div>
          </div>
        )
      )}
    </>
  );
};
