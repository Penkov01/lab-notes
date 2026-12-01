import { useMemo, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { Link } from '../components/Link';
import * as repo from '../db/repo';
import { useLive } from '../hooks/useLive';
import { goBack, navigate, paths } from '../hooks/useRoute';
import { bg } from '../i18n/bg';
import { createSearchIndex } from '../lib/search';

export function SearchScreen({ q, isDesktop }: { q: string; isDesktop: boolean }) {
  const data = useLive(() => repo.listAllLive(), []);
  const index = useMemo(() => (data ? createSearchIndex(data.analyzers, data.tabs) : null), [data]);
  const [query, setQuery] = useState(q);
  const results = useMemo(() => (index ? index.search(query) : []), [index, query]);
  const trimmed = query.trim();

  const onChange = (value: string) => {
    setQuery(value);
    // Keep the query in the URL so "Back" from a result returns to the same results.
    navigate(paths.search(value), { replace: true });
  };

  return (
    <div className="search-screen">
      <header className="top-bar search-bar">
        {!isDesktop && (
          <button type="button" className="icon-btn" onClick={() => goBack()} aria-label={bg.nav.back}>
            <ArrowLeft aria-hidden />
          </button>
        )}
        <div className="search-field">
          <Search className="search-icon" aria-hidden />
          <input
            type="search"
            className="input search-input"
            value={query}
            onChange={(e) => onChange(e.target.value)}
            placeholder={bg.search.placeholder}
            aria-label={bg.search.label}
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />
        </div>
      </header>
      <div className="screen">
        {!trimmed ? (
          <p className="hint">{bg.search.hint}</p>
        ) : !index ? null : results.length === 0 ? (
          <p className="muted">{bg.search.noResults(trimmed)}</p>
        ) : (
          <>
            <p className="muted small" aria-live="polite">
              {bg.search.resultCount(results.length)}
            </p>
            <ul className="results">
              {results.map((r) => (
                <li key={r.id}>
                  <Link
                    to={r.kind === 'tab' && r.tabId ? paths.tab(r.analyzerId, r.tabId) : paths.analyzer(r.analyzerId)}
                    className="result"
                  >
                    <span className="result-title">{r.title}</span>
                    <span className="result-meta">{r.kind === 'tab' ? r.analyzerName : bg.search.analyzerResult}</span>
                    {r.snippet && (r.snippet.before || r.snippet.match) && (
                      <span className="result-snippet">
                        {r.snippet.before}
                        {r.snippet.match && <mark>{r.snippet.match}</mark>}
                        {r.snippet.after}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
