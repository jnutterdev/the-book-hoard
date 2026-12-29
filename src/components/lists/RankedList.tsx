"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";
import {
    closestCenter,
    DndContext,
    KeyboardSensor,
    PointerSensor,
    TouchSensor,
    useSensor,
    useSensors,
    type DragEndEvent,
} from "@dnd-kit/core";
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { reorderList } from "@/app/actions/lists";
import type { LibraryRow } from "@/lib/library-rows";
import { STATUS_INFO } from "@/lib/reading-status";

const MOVE =
    "rounded-full border border-brand-line-strong px-2 py-0.5 text-xs font-bold text-brand-soft transition hover:bg-brand-line/40 disabled:cursor-not-allowed disabled:opacity-30";

interface RowProps {
    row: LibraryRow;
    rank: number;
    canReorder: boolean;
    isFirst: boolean;
    isLast: boolean;
    pending: boolean;
    onMove: (delta: -1 | 1) => void;
}

function RankedRow({ row, rank, canReorder, isFirst, isLast, pending, onMove }: RowProps) {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
        id: row.id,
        disabled: !canReorder,
    });

    return (
        <li
            ref={setNodeRef}
            // dnd-kit positions the row while it's dragged, so this has to be computed inline.
            style={{ transform: CSS.Transform.toString(transform), transition }}
            className={`flex items-center gap-3 bg-brand-surface px-4 py-3 ${isDragging ? "relative z-10 shadow-xl ring-2 ring-brand-accent" : ""}`}
        >
            {canReorder ? (
                <button
                    ref={setActivatorNodeRef}
                    type="button"
                    aria-label={`Drag to move ${row.title}`}
                    className="cursor-grab touch-none rounded px-1 text-lg leading-none text-brand-faint hover:text-brand-text active:cursor-grabbing"
                    {...attributes}
                    {...listeners}
                >
                    ⠿
                </button>
            ) : null}
            <span className="w-8 shrink-0 text-right text-lg font-extrabold text-brand-accent tabular-nums">{rank}</span>
            <Link href={`/books/${row.bookId}`} className="group flex min-w-0 flex-1 items-center gap-3">
                {row.coverUrl ? (
                    <Image src={row.coverUrl} alt="" width={40} height={60} className="h-15 w-10 shrink-0 rounded object-cover" />
                ) : (
                    <div className="h-15 w-10 shrink-0 rounded bg-brand-line" />
                )}
                <div className="min-w-0">
                    <p className="truncate font-bold group-hover:text-brand-accent">{row.title}</p>
                    <p className="truncate text-sm text-brand-muted">{row.authors.join(", ") || "Unknown author"}</p>
                </div>
            </Link>
            {row.status !== null ? (
                <span
                    className={`hidden rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap sm:inline ${STATUS_INFO[row.status].chipClass}`}
                >
                    {STATUS_INFO[row.status].label}
                </span>
            ) : null}
            {canReorder ? (
                <div className="flex shrink-0 flex-col gap-1">
                    <button
                        type="button"
                        className={MOVE}
                        onClick={() => onMove(-1)}
                        disabled={isFirst || pending}
                        aria-label={`Move ${row.title} up`}
                    >
                        ▲
                    </button>
                    <button
                        type="button"
                        className={MOVE}
                        onClick={() => onMove(1)}
                        disabled={isLast || pending}
                        aria-label={`Move ${row.title} down`}
                    >
                        ▼
                    </button>
                </div>
            ) : null}
        </li>
    );
}

interface Props {
    listId: string;
    rows: LibraryRow[];
    /** False for ranked lists on Hardcover until reordering can be sent there. */
    canReorder: boolean;
}

/** A ranked list in rank order, with drag and Move up / Move down to reorder. */
export function RankedList({ listId, rows, canReorder }: Props) {
    const [order, setOrder] = useState<LibraryRow[]>(rows);
    const [serverRows, setServerRows] = useState<LibraryRow[]>(rows);
    const [error, setError] = useState<string | null>(null);
    const [pending, startTransition] = useTransition();

    // New rows from the server (after a save or an add elsewhere) replace the local order.
    if (rows !== serverRows) {
        setServerRows(rows);
        setOrder(rows);
    }

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
        // A short press before dragging on touch screens, so swiping still scrolls the page.
        useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    const save = (next: LibraryRow[]) => {
        const previous = order;
        setOrder(next);
        setError(null);
        startTransition(async () => {
            const result = await reorderList(
                listId,
                next.map((row) => row.id),
            );
            if (!result.ok) {
                setOrder(previous);
                setError(result.error);
            }
        });
    };

    const move = (index: number, delta: -1 | 1) => {
        const target = index + delta;
        if (target < 0 || target >= order.length) return;
        save(arrayMove(order, index, target));
    };

    const onDragEnd = ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id) return;
        const from = order.findIndex((row) => row.id === active.id);
        const to = order.findIndex((row) => row.id === over.id);
        if (from < 0 || to < 0) return;
        save(arrayMove(order, from, to));
    };

    return (
        <div className="flex flex-col gap-3">
            {error ? (
                <p role="alert" className="text-sm text-status-dnf">
                    {error}
                </p>
            ) : null}
            <DndContext id={`ranked-${listId}`} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={order.map((row) => row.id)} strategy={verticalListSortingStrategy}>
                    <ol className="divide-y divide-brand-line overflow-hidden rounded-2xl border border-brand-line">
                        {order.map((row, index) => (
                            <RankedRow
                                key={row.id}
                                row={row}
                                rank={index + 1}
                                canReorder={canReorder}
                                isFirst={index === 0}
                                isLast={index === order.length - 1}
                                pending={pending}
                                onMove={(delta) => move(index, delta)}
                            />
                        ))}
                    </ol>
                </SortableContext>
            </DndContext>
        </div>
    );
}
