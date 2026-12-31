import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { desc, isNull } from "drizzle-orm";
import { Band } from "@/components/ui/Band";
import { PageBand } from "@/components/ui/PageBand";
import { Section } from "@/components/ui/Section";
import { LINK, PAGE_BAND_TITLE, ROW, ROW_LIST, ROW_TITLE } from "@/components/ui/styles";
import { db } from "@/db/client";
import { imports } from "@/db/schema";
import { UploadForm } from "@/components/import/UploadForm";
import { counted } from "@/lib/counted";

export const metadata: Metadata = { title: "Import" };

const STATUS_LABEL = {
    parsing: "Matching…",
    review: "Waiting for your review",
    committed: "Imported",
    failed: "Failed while matching",
} as const;

function formatTime(iso: string): string {
    return new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

async function PastImports() {
    await connection();
    const rows = db.select().from(imports).where(isNull(imports.deletedAt)).orderBy(desc(imports.createdAt)).all();
    if (rows.length === 0) return null;

    return (
        <Band tone="moss" fade className="gutter pt-14">
            <div className="max-w-4xl">
                <Section title="Past imports">
                    <ul className={ROW_LIST}>
                        {rows.map((row) => (
                            <li key={row.id} className={`flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 ${ROW}`}>
                                <Link href={`/import/${row.id}`} className={`${ROW_TITLE} hover:underline`}>
                                    {row.filename}
                                </Link>
                                <span>
                                    {STATUS_LABEL[row.status]} · {counted(row.rowCount, "row")} ·{" "}
                                    {formatTime(row.createdAt)}
                                </span>
                            </li>
                        ))}
                    </ul>
                </Section>
            </div>
        </Band>
    );
}

export default function ImportPage() {
    return (
        // Pulls the footer up against the last band.
        <main className="-mb-8 flex w-full flex-1 flex-col">
            <PageBand tone="forest" className="flex flex-col items-start gap-4">
                <h1 className={PAGE_BAND_TITLE}>Import</h1>
                <p className="max-w-sm text-lg">
                    Bring in a StoryGraph export. Goodreads comes later, once digital and physical copies are sorted out.
                </p>
            </PageBand>
            <Band tone="ground" className="gutter flex flex-col gap-6 pt-8 pb-24">
                <div className="flex max-w-3xl flex-col gap-6">
                    <UploadForm />
                    <p>
                        Just one book?{" "}
                        <Link href="/library/add" className={LINK}>
                            Add it by hand
                        </Link>
                    </p>
                </div>
            </Band>
            <Suspense fallback={null}>
                <PastImports />
            </Suspense>
        </main>
    );
}
