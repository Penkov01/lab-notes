import type { ReactNode } from 'react';
import type { ChainedCommands, Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  Bold,
  Check,
  CircleAlert,
  CircleDot,
  ExternalLink,
  Grid2x2X,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  LoaderCircle,
  Redo2,
  RemoveFormatting,
  Table2,
  TableColumnsSplit,
  TableRowsSplit,
  Underline,
  Undo2,
} from 'lucide-react';
import { bg } from '../i18n/bg';
import { isSafeHref } from '../lib/richtext';
import type { SaveStatus } from './autosave';

interface ToolbarProps {
  editor: Editor;
  status: SaveStatus;
  onLink: () => void;
}

export function Toolbar({ editor, status, onLink }: ToolbarProps) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      highlight: e.isActive('highlight'),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      task: e.isActive('taskList'),
      link: e.isActive('link'),
      table: e.isActive('table'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const run = (cmd: (c: ChainedCommands) => ChainedCommands) => cmd(editor.chain().focus()).run();

  const openLink = () => {
    const href: unknown = editor.getAttributes('link').href;
    if (isSafeHref(href)) window.open(href, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="editor-toolbar" role="toolbar" aria-label={bg.editor.toolbar}>
      <div className="toolbar-scroll">
        <ToolButton label={bg.editor.undo} disabled={!s.canUndo} onClick={() => run((c) => c.undo())}>
          <Undo2 />
        </ToolButton>
        <ToolButton label={bg.editor.redo} disabled={!s.canRedo} onClick={() => run((c) => c.redo())}>
          <Redo2 />
        </ToolButton>
        <Sep />
        <ToolButton label={bg.editor.bold} active={s.bold} onClick={() => run((c) => c.toggleBold())}>
          <Bold />
        </ToolButton>
        <ToolButton label={bg.editor.italic} active={s.italic} onClick={() => run((c) => c.toggleItalic())}>
          <Italic />
        </ToolButton>
        <ToolButton label={bg.editor.underline} active={s.underline} onClick={() => run((c) => c.toggleUnderline())}>
          <Underline />
        </ToolButton>
        <ToolButton label={bg.editor.highlight} active={s.highlight} onClick={() => run((c) => c.toggleHighlight())}>
          <Highlighter />
        </ToolButton>
        <Sep />
        <ToolButton label={bg.editor.heading2} active={s.h2} onClick={() => run((c) => c.toggleHeading({ level: 2 }))}>
          <Heading2 />
        </ToolButton>
        <ToolButton label={bg.editor.heading3} active={s.h3} onClick={() => run((c) => c.toggleHeading({ level: 3 }))}>
          <Heading3 />
        </ToolButton>
        <Sep />
        <ToolButton label={bg.editor.bulletList} active={s.bullet} onClick={() => run((c) => c.toggleBulletList())}>
          <List />
        </ToolButton>
        <ToolButton label={bg.editor.orderedList} active={s.ordered} onClick={() => run((c) => c.toggleOrderedList())}>
          <ListOrdered />
        </ToolButton>
        <ToolButton label={bg.editor.taskList} active={s.task} onClick={() => run((c) => c.toggleTaskList())}>
          <ListChecks />
        </ToolButton>
        <Sep />
        <ToolButton label={bg.editor.link} active={s.link} onClick={onLink}>
          <Link2 />
        </ToolButton>
        {s.link && (
          <ToolButton label={bg.editor.openLink} onClick={openLink}>
            <ExternalLink />
          </ToolButton>
        )}
        {s.table ? (
          <>
            <ToolButton label={bg.editor.addRow} onClick={() => run((c) => c.addRowAfter())}>
              <BetweenHorizontalEnd />
            </ToolButton>
            <ToolButton label={bg.editor.deleteRow} onClick={() => run((c) => c.deleteRow())}>
              <TableRowsSplit />
            </ToolButton>
            <ToolButton label={bg.editor.addColumn} onClick={() => run((c) => c.addColumnAfter())}>
              <BetweenVerticalEnd />
            </ToolButton>
            <ToolButton label={bg.editor.deleteColumn} onClick={() => run((c) => c.deleteColumn())}>
              <TableColumnsSplit />
            </ToolButton>
            <ToolButton label={bg.editor.deleteTable} onClick={() => run((c) => c.deleteTable())}>
              <Grid2x2X />
            </ToolButton>
          </>
        ) : (
          <ToolButton
            label={bg.editor.insertTable}
            onClick={() => run((c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))}
          >
            <Table2 />
          </ToolButton>
        )}
        <Sep />
        <ToolButton label={bg.editor.clearFormatting} onClick={() => run((c) => c.unsetAllMarks().clearNodes())}>
          <RemoveFormatting />
        </ToolButton>
      </div>
      <SaveIndicator status={status} />
    </div>
  );
}

interface ToolButtonProps {
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: ReactNode;
}

function ToolButton({ label, onClick, active, disabled, children }: ToolButtonProps) {
  return (
    <button
      type="button"
      className={active ? 'tool-btn is-active' : 'tool-btn'}
      aria-label={label}
      title={label}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled}
      // Keep the editor focused (and the phone keyboard open) when tapping a button.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const Sep = () => <span className="tool-sep" aria-hidden />;

function SaveIndicator({ status }: { status: SaveStatus }) {
  const text =
    status === 'dirty'
      ? bg.editor.unsaved
      : status === 'saving'
        ? bg.editor.saving
        : status === 'error'
          ? bg.editor.saveError
          : bg.editor.saved;
  const icon =
    status === 'dirty' ? (
      <CircleDot aria-hidden />
    ) : status === 'saving' ? (
      <LoaderCircle aria-hidden className="spin" />
    ) : status === 'error' ? (
      <CircleAlert aria-hidden />
    ) : (
      <Check aria-hidden />
    );
  return (
    <span className={`save-indicator is-${status}`} title={text} role={status === 'error' ? 'alert' : undefined} data-status={status}>
      {icon}
      <span className="save-text">{text}</span>
    </span>
  );
}
