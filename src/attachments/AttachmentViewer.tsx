import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Pencil, Trash2, X } from 'lucide-react';
import { useConfirm } from '../components/Confirm';
import { useToast } from '../components/Toast';
import * as repo from '../db/repo';
import type { Attachment } from '../db/types';
import { useBlob } from '../hooks/useObjectUrl';
import { bg } from '../i18n/bg';
import { downloadBlob, downloadName } from '../lib/attachments';
import { formatBytes } from '../lib/format';
import { ImageStage } from './ImageStage';
import { RenameDialog } from './RenameDialog';

// pdf.js is loaded only when a PDF is opened.
const PdfView = lazy(() => import('./PdfView'));

interface AttachmentViewerProps {
  items: Attachment[];
  index: number | null;
  onIndex: (index: number | null) => void;
}

/** Full-screen viewer (native modal dialog: Escape and the Android back gesture close it). */
export function AttachmentViewer({ items, index, onIndex }: AttachmentViewerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const current = index !== null ? items[index] : undefined;
  const open = current !== undefined;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="viewer"
      aria-label={current?.name ?? bg.attachments.viewer}
      onCancel={(e) => {
        e.preventDefault();
        onIndex(null);
      }}
    >
      {current && index !== null && (
        <ViewerContent key={current.id} attachment={current} index={index} count={items.length} onIndex={onIndex} />
      )}
    </dialog>
  );
}

interface ViewerContentProps {
  attachment: Attachment;
  index: number;
  count: number;
  onIndex: (index: number | null) => void;
}

function ViewerContent({ attachment: a, index, count, onIndex }: ViewerContentProps) {
  const { blob, failed } = useBlob(a.id, () => repo.getAttachmentBlob(a.id));
  const [renaming, setRenaming] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const go = (delta: 1 | -1) => {
    const next = index + delta;
    if (next >= 0 && next < count) onIndex(next);
  };

  useEffect(() => {
    if (a.kind !== 'image') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const remove = async () => {
    const ok = await confirm({ title: bg.attachments.confirmDeleteTitle, body: bg.attachments.confirmDeleteBody(a.name) });
    if (!ok) return;
    await repo.deleteAttachment(a.id);
    onIndex(null);
    toast({
      message: bg.attachments.deleted(a.name),
      action: { label: bg.common.undo, onClick: () => void repo.restoreAttachment(a.id) },
    });
  };

  const meta = [
    a.kind === 'pdf' ? bg.attachments.pdfBadge : null,
    a.pageCount ? bg.attachments.pages(a.pageCount) : null,
    formatBytes(a.size),
    count > 1 ? bg.attachments.position(index + 1, count) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <header className="viewer-header">
        <button type="button" className="icon-btn" onClick={() => onIndex(null)} aria-label={bg.common.close} title={bg.common.close}>
          <X aria-hidden />
        </button>
        <div className="viewer-title">
          <span className="viewer-name">{a.name}</span>
          <span className="viewer-meta">{meta}</span>
        </div>
        {count > 1 && (
          <>
            <button type="button" className="icon-btn" onClick={() => go(-1)} disabled={index === 0} aria-label={bg.attachments.previous} title={bg.attachments.previous}>
              <ChevronLeft aria-hidden />
            </button>
            <button type="button" className="icon-btn" onClick={() => go(1)} disabled={index === count - 1} aria-label={bg.attachments.next} title={bg.attachments.next}>
              <ChevronRight aria-hidden />
            </button>
          </>
        )}
        <button
          type="button"
          className="icon-btn"
          disabled={!blob}
          onClick={() => blob && downloadBlob(blob, downloadName(a.name, a.mime))}
          aria-label={bg.attachments.download}
          title={bg.attachments.download}
        >
          <Download aria-hidden />
        </button>
        <button type="button" className="icon-btn" onClick={() => setRenaming(true)} aria-label={bg.attachments.rename} title={bg.attachments.rename}>
          <Pencil aria-hidden />
        </button>
        <button type="button" className="icon-btn" onClick={() => void remove()} aria-label={bg.attachments.delete} title={bg.attachments.delete}>
          <Trash2 aria-hidden />
        </button>
      </header>

      {failed ? (
        <p className="viewer-message">{a.kind === 'pdf' ? bg.attachments.pdfError : bg.attachments.imageError}</p>
      ) : !blob ? (
        <p className="viewer-message">{bg.attachments.loading}</p>
      ) : a.kind === 'pdf' ? (
        <Suspense fallback={<p className="viewer-message">{bg.attachments.loading}</p>}>
          <PdfView blob={blob} />
        </Suspense>
      ) : (
        <ImageStage blob={blob} name={a.name} onSwipe={go} />
      )}

      <RenameDialog
        open={renaming}
        initial={a.name}
        onClose={() => setRenaming(false)}
        onSave={async (name) => {
          await repo.renameAttachment(a.id, name);
          setRenaming(false);
        }}
      />
    </>
  );
}
