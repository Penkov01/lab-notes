import { useState } from 'react';
import * as repo from '../db/repo';
import type { Tab } from '../db/types';
import { bg } from '../i18n/bg';
import { useConfirm } from './Confirm';
import { Dialog, DialogBody, DialogFooter } from './Dialog';
import { EditableRow } from './EditableRow';
import { SortableList } from './SortableList';
import { TabForm } from './TabForm';
import { useToast } from './Toast';

interface TabManagerProps {
  open: boolean;
  tabs: Tab[];
  onClose: () => void;
}

/** Reorder, rename, recolor and delete the tabs of one analyzer. */
export function TabManager({ open, tabs, onClose }: TabManagerProps) {
  const [editing, setEditing] = useState<Tab | null>(null);
  const confirm = useConfirm();
  const toast = useToast();

  const remove = async (tab: Tab) => {
    const ok = await confirm({ title: bg.tabs.confirmDeleteTitle, body: bg.tabs.confirmDeleteBody(tab.name) });
    if (!ok) return;
    await repo.deleteTab(tab.id);
    setEditing(null);
    toast({
      message: bg.tabs.deleted(tab.name),
      action: { label: bg.common.undo, onClick: () => void repo.restoreTab(tab.id) },
    });
  };

  return (
    <>
      <Dialog open={open} title={bg.tabs.manageTitle} onClose={onClose} wide>
        <DialogBody>
          <p className="hint">{bg.tabs.manageHint}</p>
          {tabs.length === 0 ? (
            <p className="muted">{bg.tabs.none}</p>
          ) : (
            <SortableList
              items={tabs}
              getLabel={(t) => t.name}
              onMove={(id, to) => void repo.moveTab(id, to)}
              renderItem={(t) => <EditableRow name={t.name} color={t.color} onEdit={() => setEditing(t)} />}
            />
          )}
        </DialogBody>
        <DialogFooter>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {bg.common.done}
          </button>
        </DialogFooter>
      </Dialog>
      <TabForm
        open={editing !== null}
        initial={editing ? { name: editing.name, color: editing.color } : undefined}
        onClose={() => setEditing(null)}
        onDelete={editing ? () => void remove(editing) : undefined}
        onSubmit={async (input) => {
          await repo.updateTab(editing!.id, input);
          setEditing(null);
        }}
      />
    </>
  );
}
