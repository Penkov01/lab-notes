import { useEffect, useRef, useState, type RefObject } from 'react';

const MIN = 1;
const MAX = 8;

interface Options {
  /** Horizontal swipe while not zoomed: 1 = next, -1 = previous. */
  onSwipe?: (direction: 1 | -1) => void;
}

/**
 * Pinch-zoom, pan, double-tap and mouse-wheel zoom for an element inside a stage.
 * Transforms are applied directly to the element (no React re-renders while moving).
 */
export function useZoomPan(
  stageRef: RefObject<HTMLElement | null>,
  targetRef: RefObject<HTMLElement | null>,
  { onSwipe }: Options = {},
) {
  const swipeRef = useRef(onSwipe);
  useEffect(() => {
    swipeRef.current = onSwipe;
  }, [onSwipe]);

  // Created once; the functions read the DOM only when called (from events), never during render.
  const [api] = useState(() => {
    const st = { s: 1, x: 0, y: 0 };
    const apply = (s: number, x: number, y: number) => {
      const stage = stageRef.current;
      const target = targetRef.current;
      if (!stage || !target) return;
      const scale = Math.min(MAX, Math.max(MIN, s));
      const maxX = Math.max(0, (target.offsetWidth * scale - stage.clientWidth) / 2);
      const maxY = Math.max(0, (target.offsetHeight * scale - stage.clientHeight) / 2);
      st.s = scale;
      st.x = Math.min(maxX, Math.max(-maxX, x));
      st.y = Math.min(maxY, Math.max(-maxY, y));
      target.style.transform = `translate(${st.x}px, ${st.y}px) scale(${scale})`;
    };
    /** Zoom to scale `s` keeping the point (fx, fy) (relative to the stage centre) still. */
    const zoomAt = (s: number, fx: number, fy: number) => {
      const s1 = Math.min(MAX, Math.max(MIN, s));
      apply(s1, fx - (s1 / st.s) * (fx - st.x), fy - (s1 / st.s) * (fy - st.y));
    };
    return {
      st,
      apply,
      zoomAt,
      zoomBy: (factor: number) => zoomAt(st.s * factor, 0, 0),
      reset: () => apply(1, 0, 0),
    };
  });

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let start: { s: number; x: number; y: number; px: number; py: number; dist: number } | null = null;
    let swipeStart: { x: number; y: number; t: number } | null = null;
    let lastTap = { t: 0, x: 0, y: 0 };

    const local = (clientX: number, clientY: number) => {
      const r = stage.getBoundingClientRect();
      return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
    };
    const pair = () => {
      const [a, b] = [...pointers.values()];
      return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
    };
    const begin = () => {
      const { s, x, y } = api.st;
      if (pointers.size >= 2) {
        const { mid, dist } = pair();
        start = { s, x, y, px: mid.x, py: mid.y, dist };
      } else if (pointers.size === 1) {
        const [p] = [...pointers.values()];
        start = { s, x, y, px: p.x, py: p.y, dist: 1 };
      } else start = null;
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        // Capture is a nicety (keeps events while the finger leaves the stage).
      }
      pointers.set(e.pointerId, local(e.clientX, e.clientY));
      if (pointers.size === 1) swipeStart = { ...local(e.clientX, e.clientY), t: e.timeStamp };
      else swipeStart = null;
      begin();
    };
    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId) || !start) return;
      pointers.set(e.pointerId, local(e.clientX, e.clientY));
      if (pointers.size >= 2) {
        const { mid, dist } = pair();
        const s = Math.min(MAX, Math.max(MIN, start.s * (dist / start.dist)));
        // Keep the image point that was under the fingers' midpoint under it.
        const px = (start.px - start.x) / start.s;
        const py = (start.py - start.y) / start.s;
        api.apply(s, mid.x - s * px, mid.y - s * py);
      } else if (api.st.s > 1) {
        const [p] = [...pointers.values()];
        api.apply(start.s, start.x + (p.x - start.px), start.y + (p.y - start.py));
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      const p = local(e.clientX, e.clientY);
      pointers.delete(e.pointerId);
      if (swipeStart && pointers.size === 0 && e.type === 'pointerup') {
        const dx = p.x - swipeStart.x;
        const dy = p.y - swipeStart.y;
        const moved = Math.hypot(dx, dy);
        if (api.st.s === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          swipeRef.current?.(dx < 0 ? 1 : -1);
        } else if (moved < 10 && e.timeStamp - swipeStart.t < 300) {
          // Double tap / double click toggles zoom at that point.
          if (e.timeStamp - lastTap.t < 320 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
            if (api.st.s > 1) api.reset();
            else api.zoomAt(2.5, p.x, p.y);
            lastTap = { t: 0, x: 0, y: 0 };
          } else lastTap = { t: e.timeStamp, x: p.x, y: p.y };
        }
      }
      swipeStart = null;
      begin();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e.clientX, e.clientY);
      api.zoomAt(api.st.s * Math.exp(-e.deltaY * 0.0025), p.x, p.y);
    };

    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerup', onUp);
    stage.addEventListener('pointercancel', onUp);
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      stage.removeEventListener('pointerdown', onDown);
      stage.removeEventListener('pointermove', onMove);
      stage.removeEventListener('pointerup', onUp);
      stage.removeEventListener('pointercancel', onUp);
      stage.removeEventListener('wheel', onWheel);
    };
  }, [stageRef, api]);

  return api;
}
