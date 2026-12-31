/** Class names shared across screens, so a button or field looks the same everywhere. */

export const CARD = "border border-brand-line bg-brand-surface";

export const INPUT =
    "w-full min-w-0 border border-brand-line-strong bg-brand-surface px-3 py-2 text-base text-brand-text";

const PRIMARY_BASE =
    "border border-brand-accent bg-brand-accent font-bold text-brand-on-accent transition-colors hover:border-brand-accent-alt hover:bg-brand-accent-alt disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY_BASE =
    "border border-brand-line-strong bg-brand-surface font-bold text-brand-text transition-colors hover:border-brand-text hover:bg-brand-ground disabled:cursor-not-allowed disabled:opacity-50";

const LARGE_BASE = "inline-flex min-h-13 items-center px-6 text-lg font-semibold text-brand-surface disabled:cursor-not-allowed disabled:opacity-60";
/** Home's main button, the only red one. Parchment only. */
export const RED_BUTTON = `${LARGE_BASE} bg-brand-rubric hover:bg-brand-text`;
/** The main button on a moss or sand band. */
export const INK_BUTTON = `${LARGE_BASE} bg-brand-text enabled:hover:bg-brand-forest`;

export const PRIMARY = `${PRIMARY_BASE} px-4 py-1.5`;
export const PRIMARY_SMALL = `${PRIMARY_BASE} px-3 py-1 text-sm`;
export const SECONDARY = `${SECONDARY_BASE} px-4 py-1.5`;
export const SECONDARY_SMALL = `${SECONDARY_BASE} px-3 py-1 text-sm`;
export const SECONDARY_TINY = `${SECONDARY_BASE} px-2 py-0.5 text-xs`;

/** One choice out of a row: like the filter tabs. */
const OPTION_BASE = "inline-flex min-h-11 items-center gap-2 border border-brand-text px-4 font-semibold transition-colors";
export const OPTION = `${OPTION_BASE} text-brand-text hover:bg-brand-surface`;
export const OPTION_ACTIVE = `${OPTION_BASE} bg-brand-text text-brand-surface`;

/** The same, for the status buttons, which can sit on top of a print. Add the status's own chip color to the picked one. */
export const PICK = `${OPTION_BASE} bg-brand-surface text-brand-text hover:bg-brand-ground`;
export const PICKED = `${OPTION_BASE} ring-1 ring-brand-text`;

/** A smaller choice: sort links, page numbers, and page sizes. */
const CHOICE_BASE = "inline-flex min-h-9 min-w-9 items-center justify-center border px-2.5";
export const CHOICE = `${CHOICE_BASE} border-transparent text-brand-text hover:border-brand-text`;
export const CHOICE_ACTIVE = `${CHOICE_BASE} border-brand-text bg-brand-text font-semibold text-brand-surface`;

/** Rows ruled off by thin lines, for lists that sit right on a band. ROW goes on each item. */
export const ROW_LIST = "border-t border-brand-text";
export const ROW = "border-b border-brand-text/40 py-4";

/** A small fact, like a book count or "Ranked". */
export const TAG = "border border-brand-line-strong bg-brand-surface px-2.5 py-1 text-brand-text";

/** A link on a band, in the band's own text color. */
export const BAND_LINK = "font-semibold underline decoration-1 underline-offset-4 hover:decoration-3";

export const LINK = "text-brand-accent underline decoration-1 underline-offset-4 hover:text-brand-accent-alt hover:decoration-2";

/** The page's main heading. The red first letter only works on parchment and cards. */
export const PAGE_TITLE = "wrap-anywhere font-heading text-5xl leading-none font-semibold pb-1 first-letter:text-brand-rubric";
/** The one big line at the top of Home. */
export const HERO_TITLE = "font-heading text-5xl leading-none font-medium first-letter:text-brand-rubric md:text-6xl lg:text-7xl xl:text-8xl";
/** Headings on the full-width bands. No red here: it's too faint on every band color. */
export const BAND_TITLE = "text-balance font-heading text-5xl leading-none font-medium lg:text-6xl xl:text-7xl";
/** The title in a PageBand. Use BAND_TITLE for names that can run long. */
export const PAGE_BAND_TITLE = "font-heading text-6xl leading-none font-medium lg:text-8xl";
/** A book or list name in a row or card. */
export const ROW_TITLE = "font-heading text-2xl leading-none font-medium wrap-anywhere";
/** A book's name on its own page. Smaller than Home's, since these run long. */
export const BOOK_TITLE = "font-heading text-5xl leading-none font-medium wrap-anywhere first-letter:text-brand-rubric lg:text-6xl";
/** A heading inside a band, like About on the book page. */
export const PART_TITLE = "font-heading text-4xl leading-none font-medium";
export const SECTION_TITLE = "font-heading text-2xl leading-tight font-semibold";
