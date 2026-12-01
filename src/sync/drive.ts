import { AuthRequiredError, OfflineError } from './types';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';
/** Resumable chunks must be multiples of 256 KiB. */
const CHUNK = 32 * 256 * 1024; // 8 MiB

export interface DriveFile {
  id: string;
  name?: string;
  modifiedTime?: string;
  createdTime?: string;
  appProperties?: Record<string, string>;
}

export class DriveError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`Drive ${status}: ${detail.slice(0, 300)}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Escapes a value for a Drive search query string literal. */
export const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/**
 * Minimal Google Drive v3 client on fetch(). Retries rate limits and server errors with
 * exponential backoff; a 401 means the token expired (AuthRequiredError).
 */
export class DriveClient {
  constructor(
    private getToken: () => Promise<string>,
    private onUnauthorized: () => Promise<void> = async () => {},
    private fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  async request(url: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
    const token = await this.getToken();
    let res: Response;
    try {
      res = await this.fetchFn(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
    } catch {
      throw new OfflineError();
    }
    if (res.status === 401) {
      await this.onUnauthorized();
      throw new AuthRequiredError();
    }
    const retryable = res.status === 429 || res.status >= 500 || (res.status === 403 && /rateLimit/i.test(await res.clone().text()));
    if (retryable && attempt < 4) {
      await sleep(2 ** attempt * 1000 + Math.random() * 500);
      return this.request(url, init, attempt + 1);
    }
    if (!res.ok && res.status !== 308) throw new DriveError(res.status, await res.text().catch(() => ''));
    return res;
  }

  async list(query: string, fields = 'id,name,modifiedTime,createdTime,appProperties'): Promise<DriveFile[]> {
    const out: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({ q: query, fields: `nextPageToken,files(${fields})`, pageSize: '1000', spaces: 'drive' });
      if (pageToken) params.set('pageToken', pageToken);
      const body = (await (await this.request(`${API}/files?${params}`)).json()) as { files?: DriveFile[]; nextPageToken?: string };
      out.push(...(body.files ?? []));
      pageToken = body.nextPageToken;
    } while (pageToken);
    return out;
  }

  async createFolder(name: string, parent: string | null, appProperties: Record<string, string>): Promise<DriveFile> {
    const res = await this.request(`${API}/files?fields=id,createdTime`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, appProperties, ...(parent && { parents: [parent] }) }),
    });
    return (await res.json()) as DriveFile;
  }

  /** Creates (no id) or replaces the content of (id) a small file in one request. */
  async uploadMultipart(meta: Record<string, unknown>, body: Blob, fileId?: string): Promise<DriveFile> {
    const boundary = `lab-notes-${Math.random().toString(36).slice(2)}`;
    const multipart = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
      `--${boundary}\r\nContent-Type: ${body.type || 'application/octet-stream'}\r\n\r\n`,
      body,
      `\r\n--${boundary}--`,
    ]);
    const url = fileId
      ? `${UPLOAD}/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id,modifiedTime`
      : `${UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime`;
    const res = await this.request(url, {
      method: fileId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipart,
    });
    return (await res.json()) as DriveFile;
  }

  /** Resumable upload (large files, unreliable networks): 8 MiB chunks, resumes after interruptions. */
  async uploadResumable(meta: Record<string, unknown>, blob: Blob): Promise<DriveFile> {
    const init = await this.request(`${UPLOAD}/files?uploadType=resumable&fields=id,modifiedTime`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': blob.type || 'application/octet-stream',
        'X-Upload-Content-Length': String(blob.size),
      },
      body: JSON.stringify(meta),
    });
    const session = init.headers.get('Location');
    if (!session) return this.uploadMultipart(meta, blob); // header not readable: small-file fallback

    const total = blob.size;
    let offset = 0;
    let failures = 0;
    for (;;) {
      const end = Math.min(offset + CHUNK, total);
      let res: Response;
      try {
        res = await this.request(session, {
          method: 'PUT',
          headers: total === 0 ? { 'Content-Range': 'bytes */0' } : { 'Content-Range': `bytes ${offset}-${end - 1}/${total}` },
          body: blob.slice(offset, end),
        });
      } catch (err) {
        if (!(err instanceof OfflineError) || ++failures > 3) throw err;
        // Interrupted: ask how much arrived, then continue from there.
        await sleep(1000 * failures);
        const status = await this.request(session, { method: 'PUT', headers: { 'Content-Range': `bytes */${total}` } });
        if (status.status !== 308) return (await status.json()) as DriveFile;
        offset = nextOffset(status.headers.get('Range'));
        continue;
      }
      if (res.status !== 308) return (await res.json()) as DriveFile;
      offset = nextOffset(res.headers.get('Range'));
    }
  }

  async download(fileId: string): Promise<Response> {
    return this.request(`${API}/files/${encodeURIComponent(fileId)}?alt=media`);
  }

  async remove(fileId: string): Promise<void> {
    try {
      await this.request(`${API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
    } catch (err) {
      if (!(err instanceof DriveError && err.status === 404)) throw err;
    }
  }

  async aboutUser(): Promise<{ email: string; name: string }> {
    const res = await this.request(`${API}/about?fields=user(displayName,emailAddress)`);
    const body = (await res.json()) as { user?: { displayName?: string; emailAddress?: string } };
    return { email: body.user?.emailAddress ?? '', name: body.user?.displayName ?? '' };
  }
}

/** "bytes=0-1048575" -> 1048576 (no header: nothing received yet). */
function nextOffset(range: string | null): number {
  const m = range && /bytes=\d+-(\d+)/.exec(range);
  return m ? Number(m[1]) + 1 : 0;
}
