export const PAGE_SIZES = [25, 50, 100, 250] as const;
export type PageSize = (typeof PAGE_SIZES)[number];
export const DEFAULT_PAGE_SIZE: PageSize = 50;

export interface PageState {
    page: number;
    per: PageSize;
}

export interface Paged<T> {
    rows: T[];
    page: number;
    per: PageSize;
    pageCount: number;
    total: number;
    /** 1-based position of the first and last row shown, or 0 when empty. */
    first: number;
    last: number;
}

export function parsePage(page: string | undefined, per: string | undefined): PageState {
    const size = PAGE_SIZES.find((option) => String(option) === per) ?? DEFAULT_PAGE_SIZE;
    const n = Number.parseInt(page ?? "", 10);
    return { page: Number.isFinite(n) && n > 0 ? n : 1, per: size };
}

/** One page of `rows`. A page past the end shows the last page. */
export function paginate<T>(rows: T[], { page, per }: PageState): Paged<T> {
    const total = rows.length;
    const pageCount = Math.max(1, Math.ceil(total / per));
    const current = Math.min(page, pageCount);
    const start = (current - 1) * per;
    const shown = rows.slice(start, start + per);
    return {
        rows: shown,
        page: current,
        per,
        pageCount,
        total,
        first: shown.length ? start + 1 : 0,
        last: start + shown.length,
    };
}

/** URL params for a page size; the default stays out of the URL. */
export function perParam(per: PageSize): Record<string, string> {
    return per === DEFAULT_PAGE_SIZE ? {} : { per: String(per) };
}

/** Page numbers to show, with null for a gap: 1 … 4 5 6 … 10. */
export function pageWindow(page: number, pageCount: number): (number | null)[] {
    const keep = new Set([1, pageCount, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pageCount));
    const sorted = [...keep].sort((a, b) => a - b);
    const out: (number | null)[] = [];
    sorted.forEach((n, index) => {
        if (index > 0 && n - sorted[index - 1] > 1) out.push(null);
        out.push(n);
    });
    return out;
}
