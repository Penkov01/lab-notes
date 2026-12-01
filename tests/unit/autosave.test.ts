import type { JSONContent } from '@tiptap/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutosaver, initialContent, type SaveStatus } from '../../src/editor/autosave';

const doc = (text: string) => ({
  toJSON: (): JSONContent => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }),
});

describe('autosave', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('debounces edits and saves the latest content once', async () => {
    const save = vi.fn(async () => {});
    const statuses: SaveStatus[] = [];
    const saver = createAutosaver({ tabId: 'a', save, onStatus: (s) => statuses.push(s), delayMs: 500 });
    saver.change(doc('1'));
    saver.change(doc('12'));
    saver.change(doc('123'));
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(save.mock.calls[0])).toContain('123');
    expect(statuses.at(-1)).toBe('saved');
  });

  it('flushes immediately (blur, page hidden, tab switch)', async () => {
    const save = vi.fn(async () => {});
    const saver = createAutosaver({ tabId: 'b', save, onStatus: () => {} });
    saver.change(doc('бързо'));
    await saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    await saver.flush(); // nothing pending: no extra save
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('keeps the content and retries when saving fails', async () => {
    let fail = true;
    const save = vi.fn(async () => {
      if (fail) throw new Error('disk full');
    });
    const statuses: SaveStatus[] = [];
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const saver = createAutosaver({ tabId: 'c', save, onStatus: (s) => statuses.push(s), retryMs: 1000 });
    saver.change(doc('важно'));
    await saver.flush();
    expect(statuses.at(-1)).toBe('error');
    expect(saver.hasPending()).toBe(true);
    fail = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(statuses.at(-1)).toBe('saved');
    expect(saver.hasPending()).toBe(false);
    errors.mockRestore();
  });

  it('reopens a tab with the latest content of this session when the stored copy is older', async () => {
    let clock = 1000;
    const saver = createAutosaver({ tabId: 'd', save: async () => {}, onStatus: () => {}, now: () => clock });
    saver.change(doc('ново'));
    await saver.flush();
    const stale = { type: 'doc', content: [] };
    expect(JSON.stringify(initialContent('d', stale, 500))).toContain('ново');
    clock = 2000;
    expect(initialContent('d', stale, 1500)).toBe(stale);
    expect(initialContent('unknown', stale, null)).toBe(stale);
  });
});
