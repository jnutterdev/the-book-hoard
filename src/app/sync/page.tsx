import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { desc } from "drizzle-orm";
import { ErrorText } from "@/components/ui/ErrorText";
import { Band } from "@/components/ui/Band";
import { PageBand } from "@/components/ui/PageBand";
import { Section } from "@/components/ui/Section";
import { PAGE_BAND_TITLE, ROW, ROW_LIST } from "@/components/ui/styles";
import { db } from "@/db/client";
import { syncRuns } from "@/db/schema";
import { summarizeStats } from "@/lib/sync/summary";
import { BackupStatus } from "@/components/sync/BackupStatus";
import { SyncQueuePanel } from "@/components/sync/SyncQueuePanel";

export const metadata: Metadata = { title: "Sync" };

const RUNS_SHOWN = 25;

function formatTime(iso: string): string {
    return new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

function duration(startedAt: string, finishedAt: string | null): string {
    if (!finishedAt) return "running";
    const seconds = (Date.parse(finishedAt) - Date.parse(startedAt)) / 1000;
    return seconds < 1 ? "<1s" : `${seconds.toFixed(1)}s`;
}

async function RunHistory() {
    await connection();
    const runs = db.select().from(syncRuns).orderBy(desc(syncRuns.startedAt)).limit(RUNS_SHOWN).all();

    if (runs.length === 0) {
        return <p>No syncs yet. Hit &ldquo;Sync now&rdquo; up top to pull from Hardcover.</p>;
    }

    return (
        <ol className={ROW_LIST}>
            {runs.map((run) => {
                const failed = run.error !== null;
                const outcome = failed
                    ? run.error
                    : run.finishedAt
                      ? run.stats
                          ? summarizeStats(run.stats)
                          : "Finished"
                      : "Running…";
                return (
                    <li key={run.id} className={ROW}>
                        <div className="flex flex-col gap-1">
                            {failed ? (
                                <ErrorText className="text-lg font-semibold">{outcome}</ErrorText>
                            ) : (
                                <p className="text-lg font-semibold">{outcome}</p>
                            )}
                            <p>
                                {formatTime(run.startedAt)} · {run.kind} · {run.trigger} ·{" "}
                                {duration(run.startedAt, run.finishedAt)}
                            </p>
                        </div>
                        {run.errorDetail ? (
                            <details className="mt-2">
                                <summary className="cursor-pointer py-1 underline-offset-4 hover:underline">
                                    Details: {run.errorDetail.kind === "needs_confirmation" ? "paused" : "failed"} while{" "}
                                    {run.errorDetail.step}
                                </summary>
                                <pre tabIndex={0} className="mt-2 overflow-x-auto bg-brand-surface p-3 text-sm">
                                    {JSON.stringify(run.errorDetail, null, 2)}
                                </pre>
                                <p className="mt-2 wrap-anywhere">
                                    Full stack traces are in ~/.local/share/the-book-hoard/logs/ for that day.
                                </p>
                            </details>
                        ) : null}
                    </li>
                );
            })}
        </ol>
    );
}

export default function SyncPage() {
    return (
        // Pulls the footer up against the last band.
        <main className="-mb-8 flex w-full flex-1 flex-col">
            <PageBand tone="sand" className="flex flex-col items-start gap-4">
                <h1 className={PAGE_BAND_TITLE}>Sync</h1>
                <p className="max-w-xs text-lg">What&rsquo;s waiting to go to Hardcover, and the last {RUNS_SHOWN} runs.</p>
            </PageBand>
            <Band tone="ground" className="gutter pt-8 pb-24">
                <div className="max-w-4xl">
                    <Suspense fallback={<p className="text-brand-muted">Checking what&rsquo;s waiting…</p>}>
                        <SyncQueuePanel />
                    </Suspense>
                </div>
            </Band>
            <Band tone="moss" fade className="gutter flex flex-col gap-14 pt-14 lg:flex-row lg:gap-20">
                <div className="min-w-0 lg:flex-2">
                    <Section title="History">
                        <Suspense fallback={<p>Loading runs…</p>}>
                            <RunHistory />
                        </Suspense>
                    </Section>
                </div>
                <div className="min-w-0 lg:flex-1">
                    <Suspense fallback={null}>
                        <BackupStatus />
                    </Suspense>
                </div>
            </Band>
        </main>
    );
}
