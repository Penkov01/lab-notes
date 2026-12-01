/**
 * Google OAuth client ID of this app (Google Cloud project "Lab Notes", type "Web application",
 * authorized JavaScript origins https://penkov01.github.io and http://localhost:5173).
 * Public by design: it identifies the app, it is not a secret. Never put secrets here.
 */
export const GOOGLE_CLIENT_ID: string =
  import.meta.env.VITE_GOOGLE_CLIENT_ID || '914590080281-r3nrl3q74t7scg1t1i1nt9t0pv5icchm.apps.googleusercontent.com';

/** Only files this app creates (non-sensitive scope). */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
