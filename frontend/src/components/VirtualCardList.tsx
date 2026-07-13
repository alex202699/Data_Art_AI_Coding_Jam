"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

interface VirtualCardListProps<T> {
  items: readonly T[];
  // renderItem must return an element with a stable `key` (e.g. the ticket id).
  renderItem: (item: T) => ReactNode;
}

// Only virtualize once a column is large enough that off-screen rendering
// actually costs something. Below this, render everything — keeps small boards
// and the frontend tests DOM-complete, and avoids scroll math on trivial lists.
const VIRTUALIZE_THRESHOLD = 50;
// Estimated card height (px) including the inter-card gap. Cards are ~1–2 lines;
// the overscan absorbs the variance so no blank gaps appear while scrolling.
const ROW_HEIGHT = 92;
const OVERSCAN = 6;
const CARD_GAP = 8;

// Hand-rolled windowed list (no dependency). For large columns it renders only
// the cards near the visible viewport of its own bounded scroll container,
// inside a spacer sized to the full list so the scrollbar stays accurate. The
// native-draggable <article> markup produced by renderItem is left untouched.
export function VirtualCardList<T>({
  items,
  renderItem,
}: VirtualCardListProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(0);

  // Track the container's visible height (drives the window size).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setViewport(el.clientHeight);
    const observer = new ResizeObserver(() => setViewport(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [items.length]);

  if (items.length <= VIRTUALIZE_THRESHOLD) {
    return <>{items.map((item) => renderItem(item))}</>;
  }

  const total = items.length * ROW_HEIGHT;
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil((viewport || ROW_HEIGHT * 8) / ROW_HEIGHT);
  const end = Math.min(items.length, start + visibleCount + OVERSCAN * 2);
  const slice = items.slice(start, end);

  return (
    <div
      ref={ref}
      className="virtual-scroll"
      onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
    >
      <div style={{ height: total, position: "relative" }}>
        <div
          style={{
            transform: `translateY(${start * ROW_HEIGHT}px)`,
            display: "flex",
            flexDirection: "column",
            gap: CARD_GAP,
          }}
        >
          {slice.map((item) => renderItem(item))}
        </div>
      </div>
    </div>
  );
}
