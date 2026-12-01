import { describe, expect, it, vi } from 'vitest';
import { DriveClient, q } from '../../src/sync/drive';
import { AuthRequiredError, OfflineError } from '../../src/sync/types';

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' }, ...init });

describe('Drive client', () => {
  it('sends the token, follows pages and escapes queries', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(json({ files: [{ id: '1' }], nextPageToken: 'p2' }))
      .mockResolvedValueOnce(json({ files: [{ id: '2' }] }));
    const drive = new DriveClient(async () => 'tok', undefined, fetchFn as typeof fetch);
    const files = await drive.list(`name = ${q("O'Brien\\x")}`);
    expect(files.map((f) => f.id)).toEqual(['1', '2']);
    const [url, init] = fetchFn.mock.calls[1];
    expect(String(url)).toContain('pageToken=p2');
    expect(new URL(String(url)).searchParams.get('q')).toBe("name = 'O\\'Brien\\\\x'");
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' });
  });

  it('builds a multipart upload with metadata first', async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ id: 'f1', modifiedTime: 't' }));
    const drive = new DriveClient(async () => 'tok', undefined, fetchFn as typeof fetch);
    await drive.uploadMultipart({ name: 'a.json' }, new Blob(['{"x":1}'], { type: 'application/json' }));
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/upload/drive/v3/files?uploadType=multipart');
    const boundary = /boundary=(.+)$/.exec((init.headers as Record<string, string>)['Content-Type'])![1];
    const body = await (init.body as Blob).text();
    expect(body).toBe(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"a.json"}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n{"x":1}\r\n--${boundary}--`,
    );
  });

  it('uploads large files in resumable chunks', async () => {
    const size = 9 * 1024 * 1024;
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { Location: 'https://upload/session' } }))
      .mockResolvedValueOnce(new Response(null, { status: 308, headers: { Range: 'bytes=0-8388607' } }))
      .mockResolvedValueOnce(json({ id: 'big' }, { status: 201 }));
    const drive = new DriveClient(async () => 'tok', undefined, fetchFn as typeof fetch);
    const f = await drive.uploadResumable({ name: 'x.pdf' }, new Blob([new Uint8Array(size)], { type: 'application/pdf' }));
    expect(f.id).toBe('big');
    const ranges = fetchFn.mock.calls.slice(1).map(([, init]) => (init as RequestInit).headers);
    expect(ranges).toEqual([
      expect.objectContaining({ 'Content-Range': `bytes 0-8388607/${size}` }),
      expect.objectContaining({ 'Content-Range': `bytes 8388608-${size - 1}/${size}` }),
    ]);
  });

  it('turns 401 into "reconnect" and network failures into "offline"', async () => {
    const onUnauthorized = vi.fn(async () => {});
    const expired = new DriveClient(async () => 'old', onUnauthorized, (async () => new Response('', { status: 401 })) as typeof fetch);
    await expect(expired.aboutUser()).rejects.toBeInstanceOf(AuthRequiredError);
    expect(onUnauthorized).toHaveBeenCalled();
    const offline = new DriveClient(async () => 'tok', undefined, (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch);
    await expect(offline.aboutUser()).rejects.toBeInstanceOf(OfflineError);
  });

  it('retries server errors and rate limits', async () => {
    vi.useFakeTimers();
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(new Response('{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}', { status: 403 }))
      .mockResolvedValueOnce(json({ user: { emailAddress: 'a@b.bg', displayName: 'А' } }));
    const drive = new DriveClient(async () => 'tok', undefined, fetchFn as typeof fetch);
    const p = drive.aboutUser();
    await vi.runAllTimersAsync();
    expect(await p).toEqual({ email: 'a@b.bg', name: 'А' });
    expect(fetchFn).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});
