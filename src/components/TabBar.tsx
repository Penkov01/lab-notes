import { useEffect, useRef, type CSSProperties } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
import type { Tab } from '../db/types';
import { paths } from '../hooks/useRoute';
import { bg } from '../i18n/bg';
import { readableTextColor } from '../lib/color';
import { Link } from './Link';

interface TabBarProps {
  analyzerId: string;
  tabs: Tab[];
  activeId: string | null;
  onAdd: () => void;
  onManage: () => void;
}

export function tabColorStyle(color: string | null): CSSProperties {
  return color
    ? ({ '--tab-color': color, '--tab-text': readableTextColor(color) } as CSSProperties)
    : ({} as CSSProperties);
}

/** Horizontally scrollable, colored tab bar. Switching tabs does not add history entries. */
export function TabBar({ analyzerId, tabs, activeId, onAdd, onManage }: TabBarProps) {
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>('[aria-current="page"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId]);

  return (
    <nav className="tab-bar" aria-label={bg.tabs.barLabel}>
      <div className="tab-scroll" ref={scroller}>
        {tabs.map((t) => {
          const active = t.id === activeId;
          return (
            <Link
              key={t.id}
              to={paths.tab(analyzerId, t.id)}
              replace
              className={`tab-pill${active ? ' is-active' : ''}${t.color ? ' has-color' : ''}`}
              aria-current={active ? 'page' : undefined}
              style={tabColorStyle(t.color)}
            >
              <span className="tab-pill-label">{t.name}</span>
            </Link>
          );
        })}
      </div>
      <div className="tab-bar-actions">
        <button type="button" className="icon-btn" onClick={onAdd} aria-label={bg.tabs.add} title={bg.tabs.add}>
          <Plus aria-hidden />
        </button>
        <button type="button" className="icon-btn" onClick={onManage} aria-label={bg.tabs.manage} title={bg.tabs.manage}>
          <SlidersHorizontal aria-hidden />
        </button>
      </div>
    </nav>
  );
}
