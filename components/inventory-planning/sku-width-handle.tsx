'use client';

import { useRef, useState } from 'react';

const MIN_WIDTH = 144;
const MAX_WIDTH = 960;
export const DEFAULT_SKU_WIDTH = 224;

export function SkuWidthHandle() {
  const [width, setWidth] = useState(DEFAULT_SKU_WIDTH);
  const drag = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);

  function resize(handle: HTMLElement, requestedWidth: number) {
    const next = Math.round(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, requestedWidth)));
    // Resize every row through CSS without rendering the entire table on each move.
    handle.closest('table')?.style.setProperty('--sku-width', `${next}px`);
    setWidth(next);
  }

  return (
    <span
      role="separator"
      aria-label="Resize SKU column"
      aria-orientation="vertical"
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      aria-valuenow={width}
      aria-valuetext={`${width} pixels`}
      tabIndex={0}
      title="Drag to resize SKU column, or use the left and right arrow keys"
      className="group absolute inset-y-0 right-0 flex w-4 cursor-col-resize touch-none select-none items-center justify-center focus-visible:outline-2 focus-visible:outline-accent"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: width };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start || start.pointerId !== event.pointerId) return;
        resize(event.currentTarget, start.startWidth + event.clientX - start.startX);
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        resize(event.currentTarget, width + (event.key === 'ArrowRight' ? 16 : -16));
      }}
    >
      <span aria-hidden="true" className="h-5 w-0.5 rounded bg-border-strong group-hover:bg-accent group-focus-visible:bg-accent" />
    </span>
  );
}
