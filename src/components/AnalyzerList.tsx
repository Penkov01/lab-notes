import type { CSSProperties } from 'react';
import { ChevronRight } from 'lucide-react';
import * as repo from '../db/repo';
import type { Analyzer } from '../db/types';
import { paths } from '../hooks/useRoute';
import { bg } from '../i18n/bg';
import { Link } from './Link';
import { SortableList } from './SortableList';

interface AnalyzerListProps {
  analyzers: Analyzer[];
  activeId?: string | null;
  reordering: boolean;
}

const colorVar = (color: string) => ({ '--item-color': color }) as CSSProperties;

export function AnalyzerList({ analyzers, activeId, reordering }: AnalyzerListProps) {
  if (reordering) {
    return (
      <SortableList
        items={analyzers}
        getLabel={(a) => a.name}
        onMove={(id, to) => void repo.moveAnalyzer(id, to)}
        renderItem={(a) => (
          <div className="analyzer-item analyzer-item-static" style={colorVar(a.color)}>
            <span className="analyzer-stripe" aria-hidden />
            <span className="analyzer-text">
              <span className="analyzer-name">{a.name}</span>
            </span>
          </div>
        )}
      />
    );
  }

  return (
    <ul className="analyzer-list" aria-label={bg.analyzers.listTitle}>
      {analyzers.map((a) => {
        const active = a.id === activeId;
        return (
          <li key={a.id}>
            <Link
              to={paths.analyzer(a.id)}
              className={active ? 'analyzer-item is-active' : 'analyzer-item'}
              aria-current={active ? 'page' : undefined}
              style={colorVar(a.color)}
            >
              <span className="analyzer-stripe" aria-hidden />
              <span className="analyzer-text">
                <span className="analyzer-name">{a.name}</span>
                {a.model && <span className="analyzer-model">{a.model}</span>}
              </span>
              <ChevronRight className="analyzer-chevron" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
