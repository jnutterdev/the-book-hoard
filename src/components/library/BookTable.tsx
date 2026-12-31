"use client";

import { useEffect, useMemo, useRef, useState, type MouseEventHandler } from "react";
import { createColumnHelper, rowSelectionFeature, tableFeatures, useTable, type RowSelectionState } from "@tanstack/react-table";
import { StatusChip } from "@/components/ui/StatusChip";
import type { LibraryRow } from "@/lib/library-rows";
import { publishedYear } from "@/lib/library-sort";
import { BookLink } from "./BookLink";
import { BulkActions, type BulkListOption } from "./BulkActions";

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function Stars({ rating }: { rating: number | null }) {
    if (rating === null) return <span className="text-brand-muted">Not rated</span>;
    return (
        <span role="img" aria-label={`${rating} of 5 stars`} className="text-lg text-brand-rubric">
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
            className="block size-6 cursor-pointer accent-brand-accent"
        />
    );
}

const features = tableFeatures({ rowSelectionFeature });
const helper = createColumnHelper<typeof features, LibraryRow>();

/** Width and responsive visibility per column, shared by header and body cells. */
const COLUMN_CLASS: Record<string, string> = {
    select: "w-10 sm:w-14",
    book: "",
    status: "hidden w-44 sm:table-cell",
    rating: "hidden w-32 whitespace-nowrap md:table-cell",
    owned: "hidden w-24 md:table-cell",
    published: "hidden w-28 whitespace-nowrap lg:table-cell",
    added: "hidden w-36 whitespace-nowrap lg:table-cell",
};

const dataColumns = [
    helper.display({
        id: "book",
        header: "Book",
        cell: ({ row }) => {
            const book = row.original;
            return (
                <BookLink book={book} />
            );
        },
    }),
    helper.display({
        id: "status",
        header: "Status",
        cell: ({ row }) => {
            const status = row.original.status;
            if (status === null) return <span className="text-brand-muted">No status</span>;
            return <StatusChip status={status} />;
        },
    }),
    helper.display({ id: "rating", header: "Rating", cell: ({ row }) => <Stars rating={row.original.rating} /> }),
    helper.display({ id: "owned", header: "Owned" }),
    helper.display({
        id: "published",
        header: "Published",
        cell: ({ row }) => publishedYear(row.original.published) ?? "",
    }),
    helper.display({
        id: "added",
        header: "Added",
        cell: ({ row }) => (row.original.addedAt ? DAY.format(new Date(row.original.addedAt)) : ""),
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
            <div>
                <table className="w-full table-fixed text-left leading-snug">
                    <thead className="border-b border-brand-line">
                        {table.getHeaderGroups().map((group) => (
                            <tr key={group.id}>
                                {group.headers.map((header) => (
                                    <th key={header.id} className={`py-3 pr-4 font-semibold ${COLUMN_CLASS[header.column.id] ?? ""}`}>
                                        {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                                    </th>
                                ))}
                            </tr>
                        ))}
                    </thead>
                    <tbody className="divide-y divide-brand-line border-b border-brand-line">
                        {table.getRowModel().rows.map((row) => (
                            <tr key={row.id} className={row.getIsSelected() ? "bg-brand-surface" : undefined}>
                                {row.getAllCells().map((cell) => (
                                    <td key={cell.id} className={`py-3 pr-4 ${COLUMN_CLASS[cell.column.id] ?? ""}`}>
                                        {cell.column.id === "owned" ? (
                                            isOwned(row.original) ? "Yes" : ""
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
