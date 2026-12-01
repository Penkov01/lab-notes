import { useState, type CSSProperties, type ReactNode } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronDown, ChevronUp, GripVertical } from 'lucide-react';
import { bg } from '../i18n/bg';

interface SortableListProps<T extends { id: string }> {
  items: readonly T[];
  getLabel: (item: T) => string;
  /** Called with the item's new index (0-based) after a drag or an up/down press. */
  onMove: (id: string, toIndex: number) => void;
  renderItem: (item: T) => ReactNode;
  className?: string;
}

/**
 * Reorderable list: drag handle (touch, mouse, keyboard) plus up/down buttons.
 * The order updates instantly; the parent persists it via onMove.
 */
export function SortableList<T extends { id: string }>({
  items,
  getLabel,
  onMove,
  renderItem,
  className,
}: SortableListProps<T>) {
  const ids = items.map((i) => i.id);
  const key = ids.join('|');
  // Optimistic order, valid only until the items from the database change.
  const [optimistic, setOptimistic] = useState<{ base: string; order: string[] } | null>(null);
  const order = optimistic && optimistic.base === key ? optimistic.order : ids;
  const byId = new Map(items.map((i) => [i.id, i]));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const move = (id: string, to: number) => {
    const from = order.indexOf(id);
    if (from < 0 || to < 0 || to >= order.length || from === to) return;
    setOptimistic({ base: key, order: arrayMove(order, from, to) });
    onMove(id, to);
  };

  const label = (id: UniqueIdentifier) => {
    const item = byId.get(String(id));
    return item ? getLabel(item) : '';
  };
  const position = (id: UniqueIdentifier | undefined) => (id === undefined ? 0 : order.indexOf(String(id)) + 1);

  const announcements: Announcements = {
    onDragStart: ({ active }) => bg.dnd.pickedUp(label(active.id)),
    onDragOver: ({ active, over }) => (over ? bg.dnd.over(label(active.id), position(over.id)) : undefined),
    onDragEnd: ({ active, over }) => (over ? bg.dnd.dropped(label(active.id), position(over.id)) : undefined),
    onDragCancel: ({ active }) => bg.dnd.cancelled(label(active.id)),
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) move(String(active.id), order.indexOf(String(over.id)));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{ announcements, screenReaderInstructions: { draggable: bg.dnd.instructions } }}
    >
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <ul className={className ? `sortable-list ${className}` : 'sortable-list'}>
          {order.map((id, index) => {
            const item = byId.get(id);
            if (!item) return null;
            return (
              <SortableRow
                key={id}
                id={id}
                label={getLabel(item)}
                isFirst={index === 0}
                isLast={index === order.length - 1}
                onUp={() => move(id, index - 1)}
                onDown={() => move(id, index + 1)}
              >
                {renderItem(item)}
              </SortableRow>
            );
          })}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

interface SortableRowProps {
  id: string;
  label: string;
  isFirst: boolean;
  isLast: boolean;
  onUp: () => void;
  onDown: () => void;
  children: ReactNode;
}

function SortableRow({ id, label, isFirst, isLast, onUp, onDown, children }: SortableRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: CSSProperties = { transform: CSS.Translate.toString(transform), transition };
  return (
    <li ref={setNodeRef} style={style} className={isDragging ? 'sortable-row is-dragging' : 'sortable-row'}>
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="icon-btn drag-handle"
        {...attributes}
        {...listeners}
        aria-label={bg.common.dragHandle(label)}
      >
        <GripVertical aria-hidden />
      </button>
      <div className="sortable-content">{children}</div>
      <button type="button" className="icon-btn" onClick={onUp} disabled={isFirst} aria-label={bg.common.moveUp(label)}>
        <ChevronUp aria-hidden />
      </button>
      <button type="button" className="icon-btn" onClick={onDown} disabled={isLast} aria-label={bg.common.moveDown(label)}>
        <ChevronDown aria-hidden />
      </button>
    </li>
  );
}
