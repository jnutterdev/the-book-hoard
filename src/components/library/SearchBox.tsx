import Form from "next/form";
import Link from "next/link";
import { BAND_LINK } from "@/components/ui/styles";
import { sortHref, type SortDir, type SortKey } from "@/lib/library-sort";

interface Props {
    path: string;
    search: string;
    /** Filter params a new search keeps, like the tab and page size. */
    params: Record<string, string>;
    sort: { key: SortKey; dir: SortDir };
}

/** Goes on a forest band. Searches on Enter, within the current tab. The page number is left out, so results start at page 1. */
export function SearchBox({ path, search, params, sort }: Props) {
    const clearHref = sortHref(path, params, sort);
    const kept = [...new URLSearchParams(clearHref.split("?")[1])];

    return (
        <Form action={path} role="search" className="flex w-full max-w-160 flex-col items-start gap-2">
            {kept.map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
            ))}
            <label htmlFor="library-search" className="font-semibold">
                Search by title or author
            </label>
            <div className="flex w-full">
                <input
                    id="library-search"
                    // Starts over when the search changes from outside the box, like Clear or the back button.
                    key={search}
                    type="search"
                    name="q"
                    defaultValue={search}
                    maxLength={200}
                    className="h-13 min-w-0 flex-1 bg-brand-surface px-4 text-lg text-brand-text"
                />
                <button type="submit" className="h-13 bg-brand-moss px-6 text-lg font-semibold text-brand-text hover:bg-brand-sand">
                    Search
                </button>
            </div>
            {search ? (
                <Link href={clearHref} className={`flex min-h-11 items-center ${BAND_LINK}`}>
                    Clear the search
                </Link>
            ) : null}
        </Form>
    );
}
