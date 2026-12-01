import type { Extensions } from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import { bg } from '../i18n/bg';
import { LINK_ATTRS, isSafeHref } from '../lib/richtext';

export function createExtensions(): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      code: false,
      codeBlock: false,
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        defaultProtocol: 'https',
        HTMLAttributes: { ...LINK_ATTRS },
        isAllowedUri: (url) => isSafeHref(url),
        shouldAutoLink: (url) => isSafeHref(url) || isSafeHref(`https://${url}`),
      },
    }),
    TaskList,
    TaskItem.configure({
      nested: true,
      a11y: { checkboxLabel: (node) => bg.editor.taskCheckbox(node.textContent) },
    }),
    TableKit.configure({ table: { resizable: false, renderWrapper: true } }),
    Highlight,
    Placeholder.configure({ placeholder: bg.editor.placeholder }),
  ];
}
