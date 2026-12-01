import type { BrowserContext, Route } from '@playwright/test';

/**
 * Stand-in for Google in end-to-end tests: a stub of the sign-in library and an
 * in-memory Google Drive (the subset of the v3 REST API the app uses), shared by
 * several browser contexts ("devices").
 */

const GIS_STUB = `
window.google = { accounts: { oauth2: {
  initTokenClient(cfg) {
    return { requestAccessToken() {
      setTimeout(() => cfg.callback({ access_token: 'fake-token-' + Date.now(), expires_in: 3600, scope: cfg.scope }), 20);
    } };
  },
  hasGrantedAllScopes(r, ...scopes) { return scopes.every((s) => (r.scope || '').split(' ').includes(s)); },
  revoke(token, done) { if (done) done({ successful: true }); },
} } };`;

interface DFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties: Record<string, string>;
  createdTime: string;
  modifiedTime: string;
  content: Buffer;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
  'access-control-expose-headers': 'Location, Range',
};

export class FakeGoogle {
  files = new Map<string, DFile>();
  /** Set to false to make every request fail with 401 (expired access). */
  tokenValid = true;
  private seq = 0;
  private sessions = new Map<string, { meta: Partial<DFile>; parts: Buffer[] }>();

  async install(context: BrowserContext) {
    await context.route('https://accounts.google.com/gsi/client', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: GIS_STUB }),
    );
    await context.route('https://www.googleapis.com/**', (route) => this.handle(route));
  }

  private time() {
    return new Date(Date.UTC(2026, 0, 1) + ++this.seq * 1000).toISOString();
  }

  private create(meta: Partial<DFile>, content: Buffer): DFile {
    const t = this.time();
    const f: DFile = {
      id: `f${this.seq}`,
      name: meta.name ?? 'untitled',
      mimeType: meta.mimeType ?? 'application/octet-stream',
      parents: meta.parents ?? ['root'],
      appProperties: meta.appProperties ?? {},
      createdTime: t,
      modifiedTime: t,
      content,
    };
    this.files.set(f.id, f);
    return f;
  }

  private view = (f: DFile) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    modifiedTime: f.modifiedTime,
    createdTime: f.createdTime,
    appProperties: f.appProperties,
  });

  private matches(f: DFile, query: string) {
    const parent = /'([^']+)' in parents/.exec(query);
    if (parent && !f.parents.includes(parent[1])) return false;
    const mime = /mimeType = '([^']+)'/.exec(query);
    if (mime && f.mimeType !== mime[1]) return false;
    const prop = /appProperties has \{ key='([^']+)' and value='([^']+)' \}/.exec(query);
    if (prop && f.appProperties[prop[1]] !== prop[2]) return false;
    return true;
  }

  private parseMultipart(contentType: string, body: Buffer): { meta: Partial<DFile>; content: Buffer } {
    const boundary = /boundary=(.+)$/.exec(contentType)![1];
    const text = body.toString('latin1');
    const parts = text.split(`--${boundary}`).slice(1, -1);
    const payload = (part: string) => part.slice(part.indexOf('\r\n\r\n') + 4, part.length - 2);
    const meta = JSON.parse(Buffer.from(payload(parts[0]), 'latin1').toString('utf8')) as Partial<DFile>;
    return { meta, content: Buffer.from(payload(parts[1]), 'latin1') };
  }

  private async handle(route: Route) {
    const req = route.request();
    const url = new URL(req.url());
    const ok = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
      route.fulfill({ status, headers: { ...CORS, ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (!this.tokenValid || !/^Bearer fake-token-/.test((await req.allHeaders()).authorization ?? '')) {
      return ok({ error: { code: 401, message: 'Invalid Credentials' } }, 401);
    }
    const path = url.pathname;
    const body = req.postDataBuffer() ?? Buffer.alloc(0);

    if (path === '/drive/v3/about') return ok({ user: { displayName: 'Тестов потребител', emailAddress: 'test@example.com' } });

    if (path === '/drive/v3/files' && req.method() === 'GET') {
      const query = url.searchParams.get('q') ?? '';
      return ok({ files: [...this.files.values()].filter((f) => this.matches(f, query)).map(this.view) });
    }
    if (path === '/drive/v3/files' && req.method() === 'POST') {
      return ok(this.view(this.create(JSON.parse(body.toString('utf8')) as Partial<DFile>, Buffer.alloc(0))));
    }
    const fileMatch = /^\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (fileMatch) {
      const f = this.files.get(fileMatch[1]);
      if (!f) return ok({ error: { code: 404 } }, 404);
      if (req.method() === 'DELETE') {
        this.files.delete(f.id);
        return route.fulfill({ status: 204, headers: CORS });
      }
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': f.mimeType }, body: f.content });
    }

    if (path === '/upload/drive/v3/files' && url.searchParams.get('uploadType') === 'multipart') {
      const { meta, content } = this.parseMultipart(req.headers()['content-type'], body);
      return ok(this.view(this.create(meta, content)));
    }
    const updateMatch = /^\/upload\/drive\/v3\/files\/([^/]+)$/.exec(path);
    if (updateMatch && req.method() === 'PATCH') {
      const f = this.files.get(updateMatch[1])!;
      f.content = this.parseMultipart(req.headers()['content-type'], body).content;
      f.modifiedTime = this.time();
      return ok(this.view(f));
    }
    if (path === '/upload/drive/v3/files' && url.searchParams.get('uploadType') === 'resumable') {
      if (req.method() === 'POST') {
        const id = `u${++this.seq}`;
        this.sessions.set(id, { meta: JSON.parse(body.toString('utf8')) as Partial<DFile>, parts: [] });
        return ok({}, 200, { location: `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${id}` });
      }
      const session = this.sessions.get(url.searchParams.get('upload_id') ?? '')!;
      session.parts.push(body);
      const range = /bytes (\d+)-(\d+)\/(\d+)/.exec(req.headers()['content-range'] ?? '');
      if (range && Number(range[2]) + 1 < Number(range[3])) {
        return route.fulfill({ status: 308, headers: { ...CORS, range: `bytes=0-${range[2]}` } });
      }
      return ok(this.view(this.create(session.meta, Buffer.concat(session.parts))));
    }
    return ok({ error: { code: 400, message: `Unhandled ${req.method()} ${path}` } }, 400);
  }
}
