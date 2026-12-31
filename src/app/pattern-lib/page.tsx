import { readFileSync } from "node:fs";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BookTable } from "@/components/library/BookTable";
import { Pager } from "@/components/library/Pager";
import { SearchBox } from "@/components/library/SearchBox";
import { SortLinks } from "@/components/library/SortLinks";
import { ListCard } from "@/components/lists/ListCard";
import { SwitchDemo } from "@/components/pattern-lib/SwitchDemo";
import { Band, type BandTone } from "@/components/ui/Band";
import { ErrorText } from "@/components/ui/ErrorText";
import { StatusChip } from "@/components/ui/StatusChip";
import {
    CARD,
    INPUT,
    LINK,
    OPTION,
    OPTION_ACTIVE,
    PAGE_TITLE,
    PRIMARY,
    PRIMARY_SMALL,
    SECONDARY,
    SECONDARY_SMALL,
    SECONDARY_TINY,
    SECTION_TITLE,
    TAG,
} from "@/components/ui/styles";
import { READING_STATUS } from "@/db/schema";
import type { LibraryRow } from "@/lib/library-rows";
import { DEFAULT_SORT } from "@/lib/library-sort";
import type { ListSummary } from "@/lib/lists";
import { paginate } from "@/lib/pagination";
import { parsePalette } from "@/lib/palette";
import { STATUS_ORDER } from "@/lib/reading-status";

export const metadata: Metadata = {
    title: "Pattern library",
    robots: { index: false, follow: false },
};

const PALETTE = parsePalette(readFileSync("src/app/globals.css", "utf8"));

const SECTIONS = [
    ["colors", "Colors"],
    ["type", "Type"],
    ["ornaments", "Ornaments"],
    ["components", "Components"],
    ["images", "Image shapes"],
] as const;

const BANDS: { tone: BandTone; name: string; note: string }[] = [
    { tone: "forest", name: "Forest", note: "Light text only" },
    { tone: "moss", name: "Moss", note: "Ink text only, no muted text or red" },
    { tone: "sand", name: "Sand", note: "Ink text only, no muted text or red" },
    { tone: "ink", name: "Ink", note: "Light text only, used for the footer" },
];

function mockRow(id: string, row: Partial<LibraryRow>): LibraryRow {
    return {
        id,
        bookId: id,
        status: null,
        rating: null,
        owned: false,
        addedAt: "2026-01-01",
        addedStamp: null,
        published: "1974",
        title: "Lorem ipsum",
        subtitle: null,
        authors: ["Dolor Sit"],
        coverUrl: null,
        localOnly: false,
        ...row,
    };
}

const ROWS: LibraryRow[] = [
    mockRow("mock-1", { status: READING_STATUS.reading, owned: true }),
    mockRow("mock-2", { title: "Consectetur adipiscing elit sed do eiusmod tempor", status: READING_STATUS.read, rating: 4.5 }),
    mockRow("mock-3", { title: "Ut enim", authors: [], status: READING_STATUS.wantToRead, published: null }),
];

const LIST: ListSummary = {
    id: "mock-list",
    name: "Lorem ipsum",
    description: null,
    count: 12,
    lastAddedAt: "2026-01-01T12:00:00.000Z",
    newest: ROWS,
};

const PAGED = paginate(Array.from({ length: 480 }), { page: 4, per: 50 });

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
    return (
        <section id={id} className="flex scroll-mt-6 flex-col gap-8">
            <h2 className="font-heading text-4xl leading-none font-semibold">{title}</h2>
            {children}
        </section>
    );
}

function Demo({ name, where, children }: { name: string; where: string; children: ReactNode }) {
    return (
        <div className="flex min-w-0 flex-col gap-3">
            <p className="text-sm">
                <span className="font-bold">{name}</span> <span className="text-brand-muted">{where}</span>
            </p>
            {children}
        </div>
    );
}

export default function PatternLibrary() {
    return (
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-20 px-6 py-10">
            <header className="flex flex-col gap-4">
                <h1 className={PAGE_TITLE}>Pattern library</h1>
                <nav aria-label="On this page" className="flex flex-wrap gap-x-6 gap-y-2">
                    {SECTIONS.map(([id, label]) => (
                        <a key={id} href={`#${id}`} className={LINK}>
                            {label}
                        </a>
                    ))}
                </nav>
            </header>

            <Section id="colors" title="Colors">
                <ul className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                    {PALETTE.map((swatch) => (
                        <li key={swatch.name} className="flex gap-4">
                            <span className="size-16 shrink-0 border border-brand-text" style={{ backgroundColor: swatch.hex }} />
                            <div className="min-w-0 text-sm">
                                <p className="font-bold">
                                    {swatch.name} <span className="font-normal text-brand-soft uppercase">{swatch.hex}</span>
                                </p>
                                <p className="text-brand-soft">{swatch.note}</p>
                            </div>
                        </li>
                    ))}
                </ul>
            </Section>

            <Section id="type" title="Type">
                <Demo name="Grenze" where="--font-heading, 500 and 600">
                    <p className="font-heading text-8xl leading-none font-medium">Aa</p>
                    <p className={PAGE_TITLE}>Page title, 48px</p>
                    <p className="font-heading text-4xl leading-none font-semibold">Band heading, 36px</p>
                    <p className={SECTION_TITLE}>Section title, 24px</p>
                </Demo>
                <Demo name="Hanken Grotesk" where="--font-sans, 400, 500, 600, and 700">
                    <p className="text-8xl leading-none">Aa</p>
                    <p>Body text, 16px. Lorem ipsum dolor sit amet, consectetur adipiscing elit.</p>
                    <p className="font-bold">Book titles and labels, 16px bold</p>
                    <p className="text-sm text-brand-soft">Secondary text, 14px</p>
                    <p className="text-sm text-brand-muted">Dates and hints, 14px</p>
                    <p className="text-xs font-bold">Status chips, 12px bold</p>
                    <p>
                        <a href="#type" className={LINK}>
                            A link
                        </a>
                    </p>
                </Demo>
            </Section>

            <Section id="ornaments" title="Ornaments">
                <Demo name="Bands" where="full-width strips with a torn top edge and a halftone fade">
                    <div className="mt-8 flex flex-col">
                        {BANDS.map((band) => (
                            <Band key={band.tone} tone={band.tone} fade={band.tone !== "ink"} className="px-6 pt-12 pb-10">
                                <p className="font-heading text-4xl leading-none font-semibold">{band.name}</p>
                                <p className="mt-2">{band.note}</p>
                                <a href="#ornaments" className="mt-2 inline-block underline underline-offset-4">
                                    A link on this band
                                </a>
                            </Band>
                        ))}
                    </div>
                </Demo>
                <Demo name="Red initial" where="the first letter of a page title, on parchment and cards">
                    <p className={PAGE_TITLE}>Lorem ipsum</p>
                </Demo>
                <Demo name="Grain" where="behind every page, never over covers">
                    <div className="h-24 border border-brand-line" />
                </Demo>
            </Section>

            <Section id="components" title="Components">
                <Demo name="Buttons" where="everywhere">
                    <div className="flex flex-wrap items-center gap-3">
                        <button type="button" className={PRIMARY}>Primary</button>
                        <button type="button" className={PRIMARY_SMALL}>Primary, small</button>
                        <button type="button" className={SECONDARY}>Secondary</button>
                        <button type="button" className={SECONDARY_SMALL}>Secondary, small</button>
                        <button type="button" className={SECONDARY_TINY}>Tiny</button>
                        <button type="button" className={PRIMARY} disabled>Turned off</button>
                    </div>
                </Demo>
                <Demo name="Status chips" where="Library, ranked lists">
                    <div className="flex flex-wrap gap-2">
                        {STATUS_ORDER.map((status) => (
                            <StatusChip key={status} status={status} />
                        ))}
                    </div>
                </Demo>
                <Demo name="Options and tags" where="Library tabs, status picker, list pages">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className={OPTION_ACTIVE}>Chosen</span>
                        <span className={OPTION}>Not chosen</span>
                        <span className={`text-sm ${TAG}`}>A tag</span>
                    </div>
                </Demo>
                <Demo name="Fields" where="Add a book, lists, reviews">
                    <div className="flex max-w-md flex-col gap-3">
                        <label className="flex flex-col gap-1 text-sm font-bold">
                            Title
                            <input className={`font-normal ${INPUT}`} placeholder="Lorem ipsum" />
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" className="size-4" defaultChecked /> A checkbox
                        </label>
                        <SwitchDemo />
                    </div>
                </Demo>
                <Demo name="Error" where="under the thing that went wrong">
                    <ErrorText>Lorem ipsum didn&rsquo;t save. Try again.</ErrorText>
                </Demo>
                <Demo name="Card" where="Home, Sync, Import, and book pages">
                    <div className={`flex flex-col gap-2 p-5 ${CARD}`}>
                        <h3 className={SECTION_TITLE}>Lorem ipsum</h3>
                        <p className="text-brand-soft">Dolor sit amet, consectetur adipiscing elit.</p>
                    </div>
                </Demo>
                <Demo name="List card" where="Home, Lists">
                    <div className="max-w-xs">
                        <ListCard list={LIST} />
                    </div>
                </Demo>
                <Demo name="Search and sort" where="Library">
                    <SearchBox path="/pattern-lib" search="" params={{}} sort={DEFAULT_SORT} />
                    <SortLinks path="/pattern-lib" params={{}} sort={DEFAULT_SORT} />
                </Demo>
                <Demo name="Book table" where="Library, list pages">
                    <BookTable rows={ROWS} ownedIds={null} />
                </Demo>
                <Demo name="Page links" where="under the Library table">
                    <Pager path="/pattern-lib" params={{}} sort={DEFAULT_SORT} paged={PAGED} />
                </Demo>
            </Section>

            <Section id="images" title="Image shapes">
                <div className="flex flex-wrap items-end gap-8">
                    {[
                        ["Table", "40×60", "h-15 w-10"],
                        ["List card", "64×96", "h-24 w-16"],
                        ["Newly hoarded", "96×144", "h-36 w-24"],
                        ["Book page", "176×264", "h-66 w-44"],
                    ].map(([name, size, shape]) => (
                        <Demo key={name} name={name} where={size}>
                            <div className={`border border-brand-text bg-linear-to-br from-brand-soft to-brand-text ${shape}`} />
                        </Demo>
                    ))}
                </div>
            </Section>
        </main>
    );
}
