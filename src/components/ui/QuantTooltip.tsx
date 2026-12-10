'use client';

import React, { useState } from 'react';
import {
  FloatingArrow,
  FloatingDelayGroup,
  FloatingPortal,
  arrow,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import { Info } from 'lucide-react';

export function QuantTooltipGroup({ children }: { children: React.ReactNode }) {
  return <FloatingDelayGroup delay={{ open: 180, close: 100 }}>{children}</FloatingDelayGroup>;
}

export function QuantTooltip({
  label,
  summary,
  formula,
  uppercaseLabel = true,
}: {
  label: string;
  summary: string;
  formula?: string;
  uppercaseLabel?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [referenceEl, setReferenceEl] = useState<HTMLButtonElement | null>(null);
  const [floatingEl, setFloatingEl] = useState<HTMLDivElement | null>(null);
  const [arrowEl, setArrowEl] = useState<SVGSVGElement | null>(null);

  const { floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: 'top',
    elements: {
      reference: referenceEl,
      floating: floatingEl,
    },
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip({ padding: 12 }),
      shift({ padding: 12 }),
      arrow({ element: arrowEl }),
    ],
  });

  const hover = useHover(context, { move: false });
  const focus = useFocus(context);
  const click = useClick(context, { ignoreMouse: true });
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'tooltip' });

  const { getReferenceProps, getFloatingProps } = useInteractions([
    hover,
    focus,
    click,
    dismiss,
    role,
  ]);

  return (
    <>
      <button
        ref={setReferenceEl}
        type="button"
        aria-label={`Explain ${label}`}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex min-h-[44px] min-w-[44px] -mx-2 -my-3 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:text-cyan-300 focus:text-cyan-300 focus:outline-none lg:m-0 lg:h-4 lg:w-4 lg:min-h-0 lg:min-w-0"
        {...getReferenceProps()}
      >
        <Info className="h-3 w-3" />
      </button>

      {open && (
        <FloatingPortal>
          <div
            ref={setFloatingEl}
            style={floatingStyles}
            className="z-50 max-w-[270px] rounded-lg border border-tq-border bg-tq-surface p-2.5 text-left shadow-2xl backdrop-blur"
            {...getFloatingProps()}
          >
            <FloatingArrow
              ref={setArrowEl}
              context={context}
              fill="var(--tq-surface)"
              stroke="var(--tq-border)"
              strokeWidth={1}
            />
            <div className={`text-[11px] font-semibold text-tq-ink ${uppercaseLabel ? '' : 'normal-case'}`}>
              {label}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-tq-muted">{summary}</p>
            {formula && (
              <div className="mt-1.5 rounded border border-tq-border bg-tq-surface-alt px-2 py-1 font-mono-num text-[10px] text-cyan-300">
                {formula}
              </div>
            )}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
