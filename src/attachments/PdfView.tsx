import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { ChevronLeft, ChevronRight, MoveHorizontal, ZoomIn, ZoomOut } from 'lucide-react';
import { bg } from '../i18n/bg';
import { isCancelled, isPasswordError, openPdf } from '../lib/pdf';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;
const PAD = 12;
const MAX_CANVAS_PIXELS = 12_000_000;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type Size = { w: number; h: number };
type LoadState =
  | { status: 'loading' }
  | { status: 'error'; password: boolean }
  | { status: 'ready'; doc: PDFDocumentProxy; base: Size };

/** In-app PDF viewer on the bundled pdf.js (works offline; Android Chrome cannot show PDFs inline). */
export default function PdfView({ blob }: { blob: Blob }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | null = null;
    (async () => {
      try {
        task = await openPdf(blob);
        if (cancelled) return;
        const doc = await task.promise;
        const first = await doc.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        if (!cancelled) setState({ status: 'ready', doc, base: { w: vp.width, h: vp.height } });
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        setState({ status: 'error', password: isPasswordError(err) });
      }
    })();
    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [blob]);

  if (state.status === 'loading') return <p className="viewer-message">{bg.attachments.loading}</p>;
  if (state.status === 'error') {
    return <p className="viewer-message">{state.password ? bg.attachments.pdfPassword : bg.attachments.pdfError}</p>;
  }
  return <PdfPages doc={state.doc} base={state.base} />;
}

function PdfPages({ doc, base }: { doc: PDFDocumentProxy; base: Size }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<string | null>(null);
  const zoomRef = useRef(1);
  const anchor = useRef<{ ratio: number; fx: number; fy: number; left: number; top: number } | null>(null);
  const total = doc.numPages;

  useEffect(() => {
    const el = scrollRef.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = width > 0 ? Math.max(0.05, (width - PAD * 2) / base.w) * zoom : 0;

  /** Changes the zoom while keeping the point (fx, fy) of the viewport in place. */
  const commitZoom = useCallback((next: number, fx?: number, fy?: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const z1 = clamp(next, MIN_ZOOM, MAX_ZOOM);
    const z0 = zoomRef.current;
    if (Math.abs(z1 - z0) < 0.001) return;
    const cx = fx ?? el.clientWidth / 2;
    const cy = fy ?? el.clientHeight / 2;
    anchor.current = { ratio: z1 / z0, fx: cx, fy: cy, left: el.scrollLeft, top: el.scrollTop };
    zoomRef.current = z1;
    setZoom(z1);
  }, []);

  useLayoutEffect(() => {
    const a = anchor.current;
    const el = scrollRef.current;
    if (!a || !el) return;
    anchor.current = null;
    el.scrollLeft = (a.left + a.fx) * a.ratio - a.fx;
    el.scrollTop = (a.top + a.fy) * a.ratio - a.fy;
  }, [zoom]);

  // Pinch (touch) and Ctrl + wheel / trackpad pinch (desktop).
  useEffect(() => {
    const el = scrollRef.current!;
    const inner = innerRef.current!;
    let pinch: { dist: number; fx: number; fy: number } | null = null;
    let ratio = 1;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const r = el.getBoundingClientRect();
      const fx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
      const fy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
      pinch = { dist: dist(e.touches), fx, fy };
      ratio = 1;
      inner.style.transformOrigin = `${el.scrollLeft + fx}px ${el.scrollTop + fy}px`;
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const z = zoomRef.current;
      ratio = clamp(dist(e.touches) / pinch.dist, MIN_ZOOM / z, MAX_ZOOM / z);
      inner.style.transform = `scale(${ratio})`;
    };
    const onEnd = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return;
      const p = pinch;
      pinch = null;
      inner.style.transform = '';
      if (Math.abs(ratio - 1) > 0.01) commitZoom(zoomRef.current * ratio, p.fx, p.fy);
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      commitZoom(zoomRef.current * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, [commitZoom]);

  const onScroll = () => {
    const el = scrollRef.current!;
    const pages = innerRef.current!.children;
    const y = el.scrollTop + el.clientHeight * 0.35;
    let lo = 0;
    let hi = pages.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if ((pages[mid] as HTMLElement).offsetTop <= y) lo = mid;
      else hi = mid - 1;
    }
    if (lo + 1 !== page) setPage(lo + 1);
  };

  const goTo = (n: number) => {
    const target = clamp(Math.round(n), 1, total);
    const el = innerRef.current?.children[target - 1] as HTMLElement | undefined;
    if (el) scrollRef.current!.scrollTo({ top: el.offsetTop - PAD / 2 });
    setPage(target);
    setDraft(null);
  };

  return (
    <div className="pdf-viewer">
      <div className="pdf-scroll" ref={scrollRef} onScroll={onScroll}>
        <div className="pdf-pages" ref={innerRef}>
          {Array.from({ length: total }, (_, i) => (
            <PdfPage key={i} doc={doc} index={i + 1} scale={scale} base={base} rootRef={scrollRef} />
          ))}
        </div>
      </div>
      <div className="pdf-controls">
        <nav className="pdf-nav" aria-label={bg.attachments.pageNav}>
          <button type="button" className="icon-btn" onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label={bg.attachments.prevPage} title={bg.attachments.prevPage}>
            <ChevronLeft aria-hidden />
          </button>
          <input
            className="pdf-page-input"
            type="text"
            inputMode="numeric"
            value={draft ?? String(page)}
            onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draft) goTo(Number(draft));
            }}
            onBlur={() => (draft ? goTo(Number(draft)) : setDraft(null))}
            aria-label={bg.attachments.pageInput}
          />
          <span className="pdf-total">{bg.attachments.pageOf(total)}</span>
          <button type="button" className="icon-btn" onClick={() => goTo(page + 1)} disabled={page >= total} aria-label={bg.attachments.nextPage} title={bg.attachments.nextPage}>
            <ChevronRight aria-hidden />
          </button>
        </nav>
        <div className="pdf-zoom">
          <button type="button" className="icon-btn" onClick={() => commitZoom(zoom / 1.25)} disabled={zoom <= MIN_ZOOM} aria-label={bg.attachments.zoomOut} title={bg.attachments.zoomOut}>
            <ZoomOut aria-hidden />
          </button>
          <button type="button" className="icon-btn" onClick={() => commitZoom(1)} aria-label={bg.attachments.fitWidth} title={bg.attachments.fitWidth}>
            <MoveHorizontal aria-hidden />
          </button>
          <button type="button" className="icon-btn" onClick={() => commitZoom(zoom * 1.25)} disabled={zoom >= MAX_ZOOM} aria-label={bg.attachments.zoomIn} title={bg.attachments.zoomIn}>
            <ZoomIn aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

interface PdfPageProps {
  doc: PDFDocumentProxy;
  index: number;
  scale: number;
  base: Size;
  rootRef: RefObject<HTMLDivElement | null>;
}

/** One page: rendered only while near the visible area, re-rendered sharply after zooming. */
function PdfPage({ doc, index, scale, base, rootRef }: PdfPageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const io = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root: rootRef.current,
      rootMargin: '100% 0px',
    });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, [rootRef]);

  useEffect(() => {
    const host = ref.current!;
    if (!near || scale <= 0) {
      host.replaceChildren(); // free the memory of pages far away
      return;
    }
    let cancelled = false;
    let task: RenderTask | null = null;
    const timer = setTimeout(async () => {
      try {
        const page = await doc.getPage(index);
        if (cancelled) return;
        const vp1 = page.getViewport({ scale: 1 });
        setSize((s) => (s && s.w === vp1.width && s.h === vp1.height ? s : { w: vp1.width, h: vp1.height }));
        let renderScale = scale * Math.min(window.devicePixelRatio || 1, 3);
        if (vp1.width * vp1.height * renderScale ** 2 > MAX_CANVAS_PIXELS) {
          renderScale = Math.sqrt(MAX_CANVAS_PIXELS / (vp1.width * vp1.height));
        }
        const viewport = page.getViewport({ scale: renderScale });
        const canvas = document.createElement('canvas');
        canvas.className = 'pdf-canvas';
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        task = page.render({ canvas, viewport, background: '#ffffff' });
        await task.promise;
        // Swap in the finished canvas (no blank flash while re-rendering after a zoom).
        if (!cancelled) host.replaceChildren(canvas);
      } catch (err) {
        if (!isCancelled(err)) console.error(err);
      }
    }, 50);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [near, scale, doc, index]);

  const s = size ?? base;
  return (
    <div
      ref={ref}
      className="pdf-page"
      style={{ width: s.w * scale, height: s.h * scale }}
      data-page={index}
      role="img"
      aria-label={bg.attachments.pageLabel(index)}
    />
  );
}
