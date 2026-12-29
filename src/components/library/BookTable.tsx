"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type MouseEventHandler } from "react";
import { createColumnHelper, rowSelectionFeature, tableFeatures, useTable, type RowSelectionState } from "@tanstack/react-table";
import type { LibraryRow } from "@/lib/library-rows";
import { publishedYear } from "@/lib/library-sort";
import { STATUS_INFO } from "@/lib/reading-status";
import { BulkActions, type BulkListOption } from "./BulkActions";

function Stars({ rating }: { rating: number | null }) {
    if (rating === null) return <span className="text-brand-faint">—</span>;
    return (
        <span className="text-status-paused" title={`${rating} of 5`}>
            {"★".repeat(Math.floor(rating))}
            {rating % 1 >= 0.5 ? "½" : ""}
        </span>
    );
}

function Checkbox({
    checked,
    indeterminate = false,
    label,
    onClick,
}: {
    checked: boolean;
    indeterminate?: boolean;
    label: string;
    onClick: MouseEventHandler<HTMLInputElement>;
}) {
    const ref = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (ref.current) ref.current.indeterminate = indeterminate && !checked;
    }, [indeterminate, checked]);
    // onClick rather than onChange: the selection handler needs the click's shiftKey for range selects.
    return (
        <input
            ref={ref}
            type="checkbox"
            aria-label={label}
            checked={checked}
            readOnly
            onClick={onClick}
            className="size-4 cursor-pointer accent-brand-accent"
        />
    );
}

const features = tableFeatures({ rowSelectionFeature });
const helper = createColumnHelper<typeof features, LibraryRow>();

/** Width and responsive visibility per column, shared by header and body cells. */
const COLUMN_CLASS: Record<string, string> = {
    select: "w-12 pr-0",
    book: "",
    status: "w-36",
    rating: "hidden w-24 whitespace-nowrap sm:table-cell",
    owned: "hidden w-20 sm:table-cell",
    published: "hidden w-28 whitespace-nowrap md:table-cell",
    added: "hidden w-28 whitespace-nowrap md:table-cell",
};

const dataColumns = [
    helper.display({
        id: "book",
        header: "Book",
        cell: ({ row }) => {
            const book = row.original;
            return (
                <Link href={`/books/${book.bookId}`} className="group flex items-center gap-3">
                    {book.coverUrl ? (
                        <Image src={book.coverUrl} alt="" width={40} height={60} className="h-15 w-10 shrink-0 rounded object-cover" />
                    ) : (
                        <div className="h-15 w-10 shrink-0 rounded bg-brand-line" />
                    )}
                    <div className="min-w-0">
                        <p className="truncate font-bold group-hover:text-brand-accent">{book.title}</p>
                        <p className="truncate text-brand-muted">{book.authors.join(", ") || "Unknown author"}</p>
                    </div>
                </Link>
            );
        },
    }),
    helper.display({
        id: "status",
        header: "Status",
        cell: ({ row }) => {
            const status = row.original.status;
            if (status === null) return <span className="text-xs text-brand-faint">No status</span>;
            return (
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${STATUS_INFO[status].chipClass}`}>
                    {STATUS_INFO[status].label}
                </span>
            );
        },
    }),
    helper.display({ id: "rating", header: "Rating", cell: ({ row }) => <Stars rating={row.original.rating} /> }),
    helper.display({ id: "owned", header: "Owned" }),
    helper.display({
        id: "published",
        header: "Published",
        cell: ({ row }) => <span className="text-brand-muted">{publishedYear(row.original.published) ?? ""}</span>,
    }),
    helper.display({
        id: "added",
        header: "Added",
        cell: ({ row }) => <span className="text-brand-muted">{row.original.addedAt ?? ""}</span>,
    }),
];

const selectColumn = helper.display({
    id: "select",
    header: ({ table }) => (
        <Checkbox
            label="Select every book on this page"
            checked={table.getIsAllRowsSelected()}
            indeterminate={table.getIsSomeRowsSelected()}
            onClick={table.getToggleAllRowsSelectedHandler()}
        />
    ),
    cell: ({ row }) => (
        <Checkbox
            label={`Select ${row.original.title}`}
            checked={row.getIsSelected()}
            onClick={row.getToggleSelectedHandler()}
        />
    ),
});

const plainColumns = helper.columns(dataColumns);
const selectableColumns = helper.columns([selectColumn, ...dataColumns]);

interface Props {
    rows: LibraryRow[];
    /** Book ids on the Owned list, when it has synced. */
    ownedIds: string[] | null;
    /** Turns on checkboxes and the bulk toolbar. */
    bulk?: { lists: BulkListOption[] };
}

/**
 * The Library's book table. Sorting happens on the server (it's in the URL), so
 * the table here only handles selection.
 */
export function BookTable({ rows, ownedIds, bulk }: Props) {
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const owned = useMemo(() => (ownedIds ? new Set(ownedIds) : null), [ownedIds]);
    const isOwned = (row: LibraryRow) => (owned ? owned.has(row.bookId) : row.owned);

    const table = useTable({
        features,
        columns: bulk ? selectableColumns : plainColumns,
        data: rows,
        getRowId: (row) => row.bookId,
        state: { rowSelection },
        onRowSelectionChange: setRowSelection,
    });

    // Built from the rows, so books a bulk change took out of this view (un-owning on the Owned tab) drop out.
    const selectedRows = rows.filter((row) => rowSelection[row.bookId]);

    return (
        <div className="flex flex-col gap-3">
            {bulk && selectedRows.length > 0 ? (
                <BulkActions
                    selected={selectedRows}
                    isOwned={isOwned}
                    lists={bulk.lists}
                    onClear={() => setRowSelection({})}
                />
            ) : null}
            <div className="overflow-hidden rounded-2xl border border-brand-line">
                <table className="w-full table-fixed text-left text-sm">
                    <thead className="bg-brand-crust text-xs tracking-widest text-brand-muted uppercase">
                        {table.getHeaderGroups().map((group) => (
                            <tr key={group.id}>
                                {group.headers.map((header) => (
                                    <th key={header.id} className={`px-4 py-3 font-bold ${COLUMN_CLASS[header.column.id] ?? ""}`}>
                                        {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                                    </th>
                                ))}
                            </tr>
                        ))}
                    </thead>
                    <tbody className="divide-y divide-brand-line bg-brand-surface">
                        {table.getRowModel().rows.map((row) => (
                            <tr key={row.id} className={row.getIsSelected() ? "bg-brand-accent/10" : undefined}>
                                {row.getAllCells().map((cell) => (
                                    <td key={cell.id} className={`px-4 py-3 ${COLUMN_CLASS[cell.column.id] ?? ""}`}>
                                        {cell.column.id === "owned" ? (
                                            <span className="text-brand-muted">{isOwned(row.original) ? "Yes" : ""}</span>
                                        ) : (
                                            <table.FlexRender cell={cell} />
                                        )}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
