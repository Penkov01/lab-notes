import { useEffect, useState } from 'react';

/** Object URL for a blob, revoked automatically. */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<{ blob: Blob; url: string } | null>(null);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    // Set asynchronously-equivalent: this runs after render, once per blob.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl({ blob, url: u });
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url && url.blob === blob ? url.url : null;
}

/** Loads a blob once per key (attachments are immutable, so no live updates are needed). */
export function useBlob(key: string, load: () => Promise<Blob | undefined>): { blob: Blob | null; failed: boolean } {
  const [state, setState] = useState<{ key: string; blob: Blob | null; failed: boolean } | null>(null);
  useEffect(() => {
    let cancelled = false;
    load().then(
      (blob) => !cancelled && setState({ key, blob: blob ?? null, failed: !blob }),
      (err: unknown) => {
        console.error(err);
        if (!cancelled) setState({ key, blob: null, failed: true });
      },
    );
    return () => {
      cancelled = true;
    };
    // `load` is derived from `key` by the caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state && state.key === key ? { blob: state.blob, failed: state.failed } : { blob: null, failed: false };
}
