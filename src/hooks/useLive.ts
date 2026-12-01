import { useEffect, useState, type DependencyList } from 'react';
import { onChange } from '../db/events';

/**
 * Runs an async query and re-runs it whenever data changes (see db/events).
 * Returns undefined until the first result for the current deps is available.
 */
export function useLive<T>(query: () => Promise<T>, deps: DependencyList): T | undefined {
  const [state, setState] = useState<{ deps: DependencyList; value: T } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let latest = 0;
    const run = () => {
      const ticket = ++latest;
      query().then(
        (value) => {
          if (!cancelled && ticket === latest) setState({ deps, value });
        },
        (err: unknown) => console.error(err),
      );
    };
    run();
    const off = onChange(run);
    return () => {
      cancelled = true;
      off();
    };
    // The caller's deps fully describe the query (checked by the exhaustive-deps rule).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  if (!state || state.deps.length !== deps.length || state.deps.some((d, i) => !Object.is(d, deps[i]))) {
    return undefined;
  }
  return state.value;
}
