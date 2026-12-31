import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { MatchCover } from "@/components/ui/MatchCover";
import { Band } from "@/components/ui/Band";
import { PageBand } from "@/components/ui/PageBand";
import { Section } from "@/components/ui/Section";
import { BAND_LINK, BAND_TITLE, LINK, ROW, ROW_LIST, ROW_TITLE } from "@/components/ui/styles";
import type { ImportCandidate, ParsedImportRow, ReadingStatus } from "@/db/schema";
import {
    ChooseAll,
    CommitBar,
    NotThisBook,
    PickButton,
    ReviewTools,
    SidePicker,
} from "@/components/import/ImportActions";
import { OpenLibraryPanel } from "@/components/import/OpenLibraryPanel";
import { counted } from "@/lib/counted";
import { getImportPreview, type FieldDiff, type RowPlan } from "@/lib/import/plan";
import { STATUS_INFO } from "@/lib/reading-status";

export const metadata: Metadata = { title: "Review import" };

const COVER_HOST = "https://assets.hardcover.app/";

/** Only links to Hardcover's own images, since the rest came from an uploaded file. */
function hardcoverImage(url: string | null): string | null {
    return url?.startsWith(COVER_HOST) ? url : null;
}

function statusLabel(status: number | null): string {
    return status === null ? "No status" : (STATUS_INFO[status as ReadingStatus]?.label ?? `Status ${status}`);
}

function ratingLabel(rating: number | null): string {
    return rating === null ? "No rating" : `${rating} ★`;
}

function diffLabel(diff: FieldDiff, side: "incoming" | "current"): string {
    const value = diff[side];
    return diff.field === "status" ? statusLabel(value) : ratingLabel(value);
}

function rowLine(parsed: ParsedImportRow): string {
    return [
        parsed.authors.slice(0, 2).join(", "),
        parsed.format,
        parsed.isbn13 ?? parsed.isbn10 ?? parsed.asin ?? "no ISBN",
    ]
        .filter(Boolean)
        .join(" · ");
}

function Rows({ children }: { children: ReactNode }) {
    return <ul className={ROW_LIST}>{children}</ul>;
}

function Row({ children }: { children: ReactNode }) {
    return <li className={ROW}>{children}</li>;
}

/** Books that need nothing from anyone, folded away. */
function Folded({ title, children }: { title: string; children: ReactNode }) {
    return (
        <details className="border-y border-brand-text/40 py-3">
            <summary className="cursor-pointer py-1 text-lg font-semibold">{title}</summary>
            <ul className="mt-3 flex flex-col gap-2 pb-2">{children}</ul>
        </details>
    );
}

function MatchedBook({ plan, detail, editable }: { plan: RowPlan; detail?: ReactNode; editable: boolean }) {
    const match = plan.match;
    const renamed = match && match.title.trim().toLowerCase() !== plan.parsed.title.trim().toLowerCase();
    return (
        <div className="flex min-w-0 flex-1 gap-4">
            <MatchCover url={hardcoverImage(match?.imageUrl ?? null)} />
            <div className="min-w-0 flex-1">
                {plan.bookId ? (
                    <Link href={`/books/${plan.bookId}`} className={`${ROW_TITLE} hover:underline`}>
                        {plan.parsed.title}
                    </Link>
                ) : (
                    <span className={ROW_TITLE}>{plan.parsed.title}</span>
                )}
                <p className="text-brand-soft">{rowLine(plan.parsed)}</p>
                {!match && plan.bookId ? <p className="text-brand-soft">Kept here only</p> : null}
                {renamed ? (
                    <p className="text-brand-soft">
                        Hardcover: {match.title}
                        {match.authors.length ? ` by ${match.authors.slice(0, 2).join(", ")}` : ""}
                    </p>
                ) : null}
                {detail}
            </div>
            {editable ? <NotThisBook rowId={plan.rowId} /> : null}
        </div>
    );
}

function Candidate({ rowId, candidate }: { rowId: string; candidate: ImportCandidate }) {
    return (
        <li className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
                <MatchCover url={hardcoverImage(candidate.imageUrl)} />
                <div className="min-w-0">
                    <p className="text-lg font-semibold wrap-anywhere">{candidate.title}</p>
                    <p className="text-brand-soft">
                        {[candidate.authors.slice(0, 3).join(", "), candidate.year, counted(candidate.readers, "reader")]
                            .filter(Boolean)
                            .join(" · ")}
                    </p>
                </div>
            </div>
            <PickButton rowId={rowId} hcBookId={candidate.hcBookId} />
        </li>
    );
}

async function ImportReview({ params }: { params: Promise<{ id: string }> }) {
    await connection();
    const { id } = await params;
    const preview = getImportPreview(id);
    if (!preview) notFound();
    const editable = preview.status === "review";

    if (preview.status === "committed") {
        return (
            <Section title="Imported" hint="This import is in the library. Its changes go to Hardcover on each sync.">
                <p>
                    Check what&rsquo;s still waiting to send on the <Link href="/sync" className={LINK}>Sync page</Link>.
                </p>
            </Section>
        );
    }
    if (preview.status === "failed") {
        return (
            <Section title="Matching failed" hint="Hardcover stopped answering partway through. Discard this one and upload the file again.">
                <CommitBar importId={preview.importId} ready={false} blocker={null} />
            </Section>
        );
    }

    const undecided = preview.differences.reduce(
        (n, plan) => n + plan.diffs.filter((diff) => diff.choice === null).length,
        0,
    );
    const blocker =
        preview.needsReview.length > 0
            ? `${counted(preview.needsReview.length, "book")} still ${preview.needsReview.length === 1 ? "needs" : "need"} a match or a skip`
            : undecided > 0
              ? `${counted(undecided, "difference")} still ${undecided === 1 ? "needs" : "need"} a pick`
              : null;

    return (
        <div className="flex flex-col gap-14">
            <Section title="Summary">
                <p className="text-brand-soft">
                    {counted(preview.rowCount, "row")}: {preview.addToLibrary.length} to add to the library,{" "}
                    {preview.differences.length} with differences, {preview.ownedOnly.length} owned-only,{" "}
                    {preview.unchanged.length} already up to date, {preview.needsReview.length} to review,{" "}
                    {preview.skipped.length} skipped.
                </p>
                <CommitBar importId={preview.importId} ready={preview.ready} blocker={blocker} />
            </Section>

            {preview.needsReview.length > 0 ? (
                <Section
                    title={`Needs a match (${preview.needsReview.length})`}
                    hint="No confident match on Hardcover. Pick the right book, search again (titles or ISBNs), add it to Hardcover from Open Library's details, or skip it."
                >
                    <Rows>
                        {preview.needsReview.map((row) => (
                            <li key={row.rowId} className={`flex flex-col gap-4 ${ROW}`}>
                                <div>
                                    <p className={ROW_TITLE}>{row.parsed.title}</p>
                                    <p className="text-brand-soft">
                                        {rowLine(row.parsed)} · {statusLabel(row.parsed.status)}
                                        {row.parsed.owned && row.parsed.physical ? " · owned" : ""}
                                    </p>
                                    {row.note ? <p className="text-brand-soft">{row.note}</p> : null}
                                </div>
                                {row.candidates.length > 0 ? (
                                    <ul className="flex flex-col gap-3 sm:pl-6">
                                        {row.candidates.map((candidate) => (
                                            <Candidate key={candidate.hcBookId} rowId={row.rowId} candidate={candidate} />
                                        ))}
                                    </ul>
                                ) : null}
                                <OpenLibraryPanel rowId={row.rowId} state={row.openLibrary} />
                                <ReviewTools
                                    rowId={row.rowId}
                                    defaultQuery={[row.parsed.title, row.parsed.authors[0]].filter(Boolean).join(" ")}
                                />
                            </li>
                        ))}
                    </Rows>
                </Section>
            ) : null}

            {preview.differences.length > 0 ? (
                <Section
                    title={`Differences (${preview.differences.length})`}
                    hint="StoryGraph and your library disagree. Pick which one wins for each."
                >
                    <ChooseAll importId={preview.importId} />
                    <Rows>
                        {preview.differences.map((plan) => (
                            <Row key={plan.rowId}>
                                <MatchedBook
                                    plan={plan}
                                    editable={editable}
                                    detail={
                                        <div className="mt-3 flex flex-wrap gap-x-8 gap-y-3">
                                            {plan.diffs.map((diff) => (
                                                <div key={diff.field}>
                                                    <p className="mb-1 font-semibold">
                                                        {diff.field === "status" ? "Status" : "Rating"}
                                                    </p>
                                                    <SidePicker
                                                        rowId={plan.rowId}
                                                        field={diff.field}
                                                        choice={diff.choice}
                                                        importLabel={diffLabel(diff, "incoming")}
                                                        currentLabel={diffLabel(diff, "current")}
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    }
                                />
                            </Row>
                        ))}
                    </Rows>
                </Section>
            ) : null}

            {preview.addToLibrary.length > 0 ? (
                <Section
                    title={`Add to library (${preview.addToLibrary.length})`}
                    hint="Not in your library yet. These go into Hardcover with this status."
                >
                    <Rows>
                        {preview.addToLibrary.map((plan) => (
                            <Row key={plan.rowId}>
                                <MatchedBook
                                    plan={plan}
                                    editable={editable}
                                    detail={
                                        <p className="text-brand-soft">
                                            {statusLabel(plan.addToLibrary?.status ?? null)}
                                            {plan.addToLibrary?.rating ? ` · ${ratingLabel(plan.addToLibrary.rating)}` : ""}
                                            {plan.ownedAdd ? " · add to Owned" : ""}
                                            {plan.newReads.length ? ` · read ${plan.newReads.join(", ")}` : ""}
                                        </p>
                                    }
                                />
                            </Row>
                        ))}
                    </Rows>
                </Section>
            ) : null}

            {preview.ownedOnly.length > 0 ? (
                <Section
                    title={`Add to Owned (${preview.ownedOnly.length})`}
                    hint="Physical copies you own, going on the Owned list only. No status gets set."
                >
                    <Rows>
                        {preview.ownedOnly.map((plan) => (
                            <Row key={plan.rowId}>
                                <MatchedBook plan={plan} editable={editable} />
                            </Row>
                        ))}
                    </Rows>
                </Section>
            ) : null}

            {preview.unchanged.length > 0 ? (
                <Folded title={`Already up to date (${preview.unchanged.length})`}>
                        {preview.unchanged.map((plan) => (
                            <li key={plan.rowId}>
                                {plan.parsed.title}
                                {plan.newReads.length ? ` · saves read date ${plan.newReads.join(", ")}` : ""}
                            </li>
                        ))}
                    </Folded>
            ) : null}

            {preview.skipped.length > 0 ? (
                <Folded title={`Skipped (${preview.skipped.length})`}>
                        {preview.skipped.map((row) => (
                            <li key={row.rowId}>
                                {row.title} <span className="text-brand-muted">· {row.note}</span>
                            </li>
                        ))}
                    </Folded>
            ) : null}
        </div>
    );
}

export default function ImportReviewPage(props: PageProps<"/import/[id]">) {
    return (
        <main className="flex w-full flex-1 flex-col">
            <PageBand tone="forest" className="flex flex-col items-start gap-4">
                <Link href="/import" className={`flex min-h-11 items-center ${BAND_LINK}`}>
                    All imports
                </Link>
                <h1 className={BAND_TITLE}>Review import</h1>
            </PageBand>
            <Band tone="ground" className="gutter pt-8 pb-16">
                <div className="max-w-4xl">
                    <Suspense fallback={<p className="text-brand-muted">Loading the import…</p>}>
                        <ImportReview params={props.params} />
                    </Suspense>
                </div>
            </Band>
        </main>
    );
}
