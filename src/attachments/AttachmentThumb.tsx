import { FileText, Image as ImageIcon } from 'lucide-react';
import * as repo from '../db/repo';
import type { Attachment } from '../db/types';
import { useBlob, useObjectUrl } from '../hooks/useObjectUrl';
import { makeThumb } from '../lib/attachments';

const failed = new Set<string>();

/** Stored thumbnail, regenerated from the file when missing (e.g. after a restore or sync). */
async function loadThumb(a: Attachment): Promise<Blob | undefined> {
  const existing = await repo.getThumb(a.id);
  if (existing || failed.has(a.id)) return existing;
  try {
    const file = await repo.getAttachmentBlob(a.id);
    const thumb = file && (await makeThumb(file, a.kind));
    if (thumb) {
      await repo.putThumb(a.id, thumb);
      return thumb;
    }
  } catch (err) {
    console.warn('Thumbnail failed', err);
  }
  failed.add(a.id);
  return undefined;
}

export function AttachmentThumb({ attachment }: { attachment: Attachment }) {
  const { blob } = useBlob(`thumb:${attachment.id}`, () => loadThumb(attachment));
  const url = useObjectUrl(blob);
  const pdf = attachment.kind === 'pdf';
  if (url) {
    return <img src={url} alt="" className={pdf ? 'thumb-img is-pdf' : 'thumb-img'} decoding="async" draggable={false} />;
  }
  return <span className="thumb-img thumb-icon">{pdf ? <FileText aria-hidden /> : <ImageIcon aria-hidden />}</span>;
}
