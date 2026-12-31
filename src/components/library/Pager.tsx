import Link from "next/link";
import { sortHref, type SortDir, type SortKey } from "@/lib/library-sort";
import { PAGE_SIZES, pageWindow, perParam, type PageSize, type Paged } from "@/lib/pagination";

interface Props {
    path: string;
    /** Filter params to keep on every link. */
    params: Record<string, string>;
    sort: { key: SortKey; dir: SortDir };
    paged: Paged<unknown>;
}

const LINK = "border border-transparent px-2.5 py-0.5 text-brand-text hover:border-brand-line-strong";
const ACTIVE = "border border-brand-text bg-brand-text px-2.5 py-0.5 font-bold text-brand-surface";

/** "1–50 of 245", page links, and the page size choice under the Library table. */
export function Pager({ path, params, sort, paged }: Props) {
    const href = (page: number, per: PageSize = paged.per) =>
        sortHref(path, { ...params, ...perParam(per), ...(page > 1 ? { page: String(page) } : {}) }, sort);

    return (
        <div className="flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-brand-muted">
                {paged.total === 0 ? "No books" : `${paged.first}–${paged.last} of ${paged.total}`}
            </p>
            {paged.pageCount > 1 ? (
                <nav aria-label="Pages" className="flex flex-wrap items-center gap-1">
                    {paged.page > 1 ? (
                        <Link href={href(paged.page - 1)} className={LINK} rel="prev">
                            ← Prev
                        </Link>
                    ) : null}
                    {pageWindow(paged.page, paged.pageCount).map((n, index) =>
                        n === null ? (
                            <span key={`gap-${index}`} className="px-1 text-brand-muted">
                                …
                            </span>
                        ) : (
                            <Link
                                key={n}
                                href={href(n)}
                                aria-current={n === paged.page ? "page" : undefined}
                                className={n === paged.page ? ACTIVE : LINK}
                            >
                                {n}
                            </Link>
                        ),
                    )}
                    {paged.page < paged.pageCount ? (
                        <Link href={href(paged.page + 1)} className={LINK} rel="next">
                            Next →
                        </Link>
                    ) : null}
                </nav>
            ) : null}
            <nav aria-label="Books per page" className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-brand-muted">Per page</span>
                {PAGE_SIZES.map((size) => (
                    <Link
                        key={size}
                        href={href(1, size)}
                        aria-current={size === paged.per ? "true" : undefined}
                        className={size === paged.per ? ACTIVE : LINK}
                    >
                        {size}
                    </Link>
                ))}
            </nav>
        </div>
    );
}
