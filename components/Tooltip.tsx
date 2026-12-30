import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps {
  content: React.ReactNode;
  shortcut?: string;
  placement?: TooltipPlacement;
  delayMs?: number;
  maxWidthClass?: string;
  disabled?: boolean;
  className?: string;
  children: React.ReactElement;
}

interface Coords {
  top: number;
  left: number;
  actualPlacement: TooltipPlacement;
}

const GAP = 8;
const VIEWPORT_MARGIN = 10;

function computeCoords(
  triggerRect: DOMRect,
  tipRect: DOMRect,
  preferred: TooltipPlacement
): Coords {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const fits: Record<TooltipPlacement, boolean> = {
    top: triggerRect.top - tipRect.height - GAP >= VIEWPORT_MARGIN,
    bottom: triggerRect.bottom + tipRect.height + GAP <= vh - VIEWPORT_MARGIN,
    left: triggerRect.left - tipRect.width - GAP >= VIEWPORT_MARGIN,
    right: triggerRect.right + tipRect.width + GAP <= vw - VIEWPORT_MARGIN,
  };

  let actualPlacement = preferred;
  if (!fits[preferred]) {
    const fallbackOrder: Record<TooltipPlacement, TooltipPlacement[]> = {
      top: ['bottom', 'right', 'left'],
      bottom: ['top', 'right', 'left'],
      left: ['right', 'top', 'bottom'],
      right: ['left', 'top', 'bottom'],
    };
    const next = fallbackOrder[preferred].find((p) => fits[p]);
    if (next) actualPlacement = next;
  }

  let top = 0;
  let left = 0;

  if (actualPlacement === 'top') {
    top = triggerRect.top - tipRect.height - GAP;
    left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
  } else if (actualPlacement === 'bottom') {
    top = triggerRect.bottom + GAP;
    left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
  } else if (actualPlacement === 'left') {
    top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
    left = triggerRect.left - tipRect.width - GAP;
  } else {
    top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
    left = triggerRect.right + GAP;
  }

  left = Math.max(VIEWPORT_MARGIN, Math.min(vw - tipRect.width - VIEWPORT_MARGIN, left));
  top = Math.max(VIEWPORT_MARGIN, Math.min(vh - tipRect.height - VIEWPORT_MARGIN, top));

  return { top, left, actualPlacement };
}

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  shortcut,
  placement = 'bottom',
  delayMs = 180,
  maxWidthClass = 'max-w-[240px]',
  disabled = false,
  className = 'inline-flex items-center max-w-full',
  children,
}) => {
  const id = useId();
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
    setCoords(null);
  }, [clearTimer]);

  const show = useCallback(
    (immediate = false) => {
      if (disabled || !content) return;
      clearTimer();
      if (immediate) {
        setOpen(true);
      } else {
        timerRef.current = window.setTimeout(() => {
          setOpen(true);
        }, delayMs);
      }
    },
    [clearTimer, content, delayMs, disabled]
  );

  useEffect(() => {
    if (!open || !triggerRef.current || !tipRef.current) return;
    const updatePosition = () => {
      if (!triggerRef.current || !tipRef.current) return;
      const tRect = triggerRef.current.getBoundingClientRect();
      const tipRect = tipRef.current.getBoundingClientRect();
      setCoords(computeCoords(tRect, tipRect, placement));
    };
    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, placement, content]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  // Also close if user hits Escape or clicks inside trigger
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, hide]);

  if (disabled || !content) {
    return children;
  }

  return (
    <>
      <span
        ref={triggerRef}
        className={className}
        onMouseEnter={() => show(false)}
        onMouseLeave={hide}
        onFocus={() => show(true)}
        onBlur={hide}
        onMouseDown={hide}
        aria-describedby={open ? id : undefined}
      >
        {children}
      </span>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            style={{
              position: 'fixed',
              top: coords ? `${coords.top}px` : '-9999px',
              left: coords ? `${coords.left}px` : '-9999px',
              zIndex: 9999,
            }}
            className={`pointer-events-none px-2.5 py-1.5 rounded-md bg-slate-900 text-white text-[11px] leading-snug shadow-xl border border-slate-700/80 ${maxWidthClass} ${
              coords ? 'opacity-100' : 'opacity-0'
            } transition-opacity duration-100`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-slate-100">{content}</span>
              {shortcut && (
                <kbd className="shrink-0 font-mono text-[10px] leading-none px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                  {shortcut}
                </kbd>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default Tooltip;
