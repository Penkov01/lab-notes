import { memo, useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import * as repo from '../db/repo';
import type { Tab } from '../db/types';
import { bg } from '../i18n/bg';
import { createAutosaver, initialContent, type SaveStatus } from './autosave';
import { createExtensions } from './extensions';
import { LinkDialog } from './LinkDialog';
import { Toolbar } from './Toolbar';

interface NoteEditorProps {
  tab: Tab;
}

// Keep the caret clear of the sticky tab bar + toolbar when the editor scrolls.
const SCROLL_GAP = { top: 130, bottom: 48, left: 0, right: 0 };

const editorProps = (tabName: string) => ({
  attributes: {
    class: 'note-content',
    role: 'textbox',
    'aria-multiline': 'true',
    spellcheck: 'true',
    lang: 'bg',
    autocapitalize: 'sentences',
    'aria-label': bg.editor.label(tabName),
  },
  scrollMargin: SCROLL_GAP,
  scrollThreshold: SCROLL_GAP,
});

/**
 * Rich-text editor for one tab (mounted with key = tab id). Autosaves after a short
 * pause, and immediately on blur, when the page is hidden, and on unmount.
 */
function NoteEditor({ tab }: NoteEditorProps) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [saver] = useState(() =>
    createAutosaver({
      tabId: tab.id,
      initialVersion: tab.contentUpdatedAt,
      save: async (content, basedOn) => (await repo.updateTabContent(tab.id, content, basedOn)).contentUpdatedAt,
      onStatus: setStatus,
    }),
  );
  const [link, setLink] = useState<{ url: string; canRemove: boolean } | null>(null);

  const editor = useEditor({
    extensions: createExtensions(),
    content: initialContent(tab.id, tab.content, tab.contentUpdatedAt) ?? '',
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: editorProps(tab.name),
    onUpdate: ({ editor: e }) => saver.change(e.state.doc),
    onBlur: () => void saver.flush(),
  });

  useEffect(() => {
    editor.setOptions({ editorProps: editorProps(tab.name) });
  }, [editor, tab.name]);

  // The note was changed elsewhere (sync from another device, another window, a restored
  // version). Show it, unless the user is typing: then their text wins when saved and the
  // other version goes into "Предишни версии" (see repo.updateTabContent).
  const incoming = tab.contentUpdatedAt;
  const incomingContent = tab.content;
  useEffect(() => {
    const shown = saver.version();
    if (incoming === null || incoming === shown || (shown !== null && incoming < shown)) return;
    if (saver.hasPending() || status === 'saving') return;
    saver.showVersion(incoming);
    editor.commands.setContent(incomingContent ?? '', { emitUpdate: false });
  }, [editor, saver, status, incoming, incomingContent]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void saver.flush();
    };
    const onPageHide = () => void saver.flush();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      void saver.flush();
      saver.dispose();
    };
  }, [saver]);

  const openLinkDialog = () => {
    const href: unknown = editor.getAttributes('link').href;
    setLink({ url: typeof href === 'string' ? href : '', canRemove: editor.isActive('link') });
  };

  const saveLink = (href: string) => {
    const chain = editor.chain().focus();
    if (editor.state.selection.empty && !editor.isActive('link')) {
      chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      chain.extendMarkRange('link').setLink({ href }).run();
    }
    setLink(null);
  };

  const removeLink = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLink(null);
  };

  return (
    <div className="editor">
      <Toolbar editor={editor} status={status} onLink={openLinkDialog} />
      <EditorContent editor={editor} className="editor-content" />
      <LinkDialog
        open={link !== null}
        initialUrl={link?.url ?? ''}
        canRemove={link?.canRemove ?? false}
        onClose={() => setLink(null)}
        onSave={saveLink}
        onRemove={removeLink}
      />
    </div>
  );
}

export default memo(
  NoteEditor,
  (prev, next) =>
    prev.tab.id === next.tab.id && prev.tab.name === next.tab.name && prev.tab.contentUpdatedAt === next.tab.contentUpdatedAt,
);
