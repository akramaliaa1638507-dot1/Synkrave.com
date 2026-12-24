import { useRef, type TouchEvent } from "react";

/** Closes a panel when the finger is swiped toward the edge it came from. A downward swipe only counts while the panel is scrolled to the top. */
export function useSwipeClose(direction: "right" | "down", close: () => void) {
  const start = useRef<{ x: number; y: number; top: number } | null>(null);
  return {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      const touch = event.touches[0];
      if (touch) start.current = { x: touch.clientX, y: touch.clientY, top: event.currentTarget.scrollTop };
    },
    onTouchEnd: (event: TouchEvent<HTMLElement>) => {
      const from = start.current;
      const touch = event.changedTouches[0];
      start.current = null;
      if (!from || !touch) return;
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (direction === "right" ? dx > 70 && dx > Math.abs(dy) * 1.5 : from.top <= 0 && dy > 90 && dy > Math.abs(dx) * 1.5) close();
    },
  };
}
