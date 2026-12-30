import Form from "next/form";
import Link from "next/link";
import { sortHref, type SortDir, type SortKey } from "@/lib/library-sort";

interface Props {
    path: string;
    search: string;
    /** Filter params a new search keeps, like the tab and page size. */
    params: Record<string, string>;
    sort: { key: SortKey; dir: SortDir };
}

/** Searches on Enter, within the current tab. The page number is left out, so results start at page 1. */
export function SearchBox({ path, search, params, sort }: Props) {
    const clearHref = sortHref(path, params, sort);
    const kept = [...new URLSearchParams(clearHref.split("?")[1])];

    return (
        <Form action={path} role="search" className="flex flex-wrap items-center gap-2">
            {kept.map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
            ))}
            <input
                // Starts over when the search changes from outside the box, like Clear or the back button.
                key={search}
                type="search"
                name="q"
                defaultValue={search}
                maxLength={200}
                aria-label="Search by title or author"
                placeholder="Title or author"
                className="min-w-0 flex-1 rounded-full border border-brand-line-strong bg-brand-ground px-4 py-1.5 text-base text-brand-text placeholder:text-brand-faint focus:border-brand-accent focus:outline-none sm:max-w-sm"
            />
            <button
                type="submit"
                className="rounded-full border border-brand-line-strong px-3 py-1.5 text-sm font-bold text-brand-soft transition hover:bg-brand-line/40"
            >
                Search
            </button>
            {search ? (
                <Link href={clearHref} className="px-1 text-sm text-brand-muted hover:text-brand-text">
                    Clear
                </Link>
            ) : null}
        </Form>
    );
}
