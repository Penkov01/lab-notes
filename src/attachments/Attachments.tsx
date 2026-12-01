import { useRef, useState, type ChangeEvent } from 'react';
import { Camera, LoaderCircle, Paperclip } from 'lucide-react';
import { useToast } from '../components/Toast';
import * as repo from '../db/repo';
import type { Tab } from '../db/types';
import { useLive } from '../hooks/useLive';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { bg } from '../i18n/bg';
import { AttachmentError, isQuotaError, processFile } from '../lib/attachments';
import { fileStamp } from '../lib/format';
import { AttachmentThumb } from './AttachmentThumb';
import { AttachmentViewer } from './AttachmentViewer';

/** Photos and PDFs of one tab: add (files or camera), thumbnail grid, viewer. */
export function Attachments({ tab }: { tab: Tab }) {
  const items = useLive(() => repo.listAttachments(tab.id), [tab.id]);
  const touch = useMediaQuery('(pointer: coarse)');
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  const list = items ?? [];
  const viewIndex = viewing ? list.findIndex((a) => a.id === viewing) : -1;

  const addFiles = async (files: File[], fromCamera: boolean) => {
    if (files.length === 0) return;
    setProgress({ done: 0, total: files.length });
    let added = 0;
    const errors: string[] = [];
    for (const [i, file] of files.entries()) {
      try {
        const name = fromCamera ? bg.attachments.photoName(fileStamp(Date.now())) : undefined;
        await repo.addAttachment(tab.id, await processFile(file, name));
        added++;
      } catch (err) {
        if (err instanceof AttachmentError) {
          errors.push(bg.attachments[err.code](err.fileName));
        } else if (isQuotaError(err)) {
          errors.push(bg.attachments.noSpace);
          break;
        } else {
          console.error(err);
          errors.push(bg.attachments.readFailed(file.name));
        }
      }
      setProgress({ done: i + 1, total: files.length });
    }
    setProgress(null);
    for (const message of errors) toast({ message, duration: 10_000 });
    if (added) toast({ message: bg.attachments.added(added) });
  };

  const onPick = (e: ChangeEvent<HTMLInputElement>, fromCamera: boolean) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = ''; // allow picking the same file again
    void addFiles(files, fromCamera);
  };

  const headingId = `attachments-${tab.id}`;
  return (
    <section className="attachments" aria-labelledby={headingId}>
      <div className="attachments-head">
        <h3 id={headingId}>
          <Paperclip aria-hidden />
          {bg.attachments.title}
          {list.length > 0 && <span className="muted">({list.length})</span>}
        </h3>
        <div className="attachments-actions">
          {touch && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => cameraInput.current?.click()} disabled={!!progress}>
              <Camera aria-hidden />
              {bg.attachments.camera}
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileInput.current?.click()} disabled={!!progress}>
            <Paperclip aria-hidden />
            {bg.attachments.add}
          </button>
        </div>
        {/* On Android the first input opens the system chooser (camera, gallery, files). */}
        <input ref={fileInput} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={(e) => onPick(e, false)} />
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPick(e, true)} />
      </div>

      {progress && (
        <p className="attachments-progress" role="status">
          <LoaderCircle className="spin" aria-hidden />
          {bg.attachments.adding(progress.done, progress.total)}
        </p>
      )}

      {list.length > 0 && (
        <ul className="thumb-grid">
          {list.map((a) => (
            <li key={a.id}>
              <button type="button" className="thumb" onClick={() => setViewing(a.id)} aria-label={bg.attachments.open(a.name)} title={a.name}>
                <AttachmentThumb attachment={a} />
                {a.kind === 'pdf' && <span className="thumb-badge">{bg.attachments.pdfBadge}</span>}
                <span className="thumb-name">{a.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <AttachmentViewer
        items={list}
        index={viewIndex >= 0 ? viewIndex : null}
        onIndex={(i) => setViewing(i === null ? null : (list[i]?.id ?? null))}
      />
    </section>
  );
}
