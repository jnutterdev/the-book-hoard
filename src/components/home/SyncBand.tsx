import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Band } from "@/components/ui/Band";
import { Print } from "@/components/ui/Print";
import { BAND_LINK, BAND_TITLE } from "@/components/ui/styles";
import { checkHardcoverConnection } from "@/lib/hardcover/me";
import { griffinReport, type GriffinReport } from "@/lib/sync/griffin-report";
import { getSyncQueue } from "@/lib/sync/queue";
import { getSyncStatus } from "@/lib/sync/status";
import { SyncNowButton } from "./SyncNowButton";

export async function SyncReport() {
    // Without this, the missing-key branch never fetches and would be prerendered at build.
    await connection();
    const hardcover = await checkHardcoverConnection();
    const status = getSyncStatus();
    return <ReportText report={griffinReport(hardcover, status, getSyncQueue())} running={status.running} />;
}

export function SyncReportFallback() {
    return (
        <ReportText
            report={{ title: "Looking for the griffin", detail: "Knocking on Hardcover's door.", canSync: false }}
            running={false}
        />
    );
}

function ReportText({ report, running }: { report: GriffinReport; running: boolean }) {
    return (
        <>
            <h2 className={BAND_TITLE}>{report.title}</h2>
            <p className="text-lg wrap-anywhere">{report.detail}</p>
            <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
                {report.canSync ? <SyncNowButton running={running} /> : null}
                <Link href="/sync" className={`flex min-h-11 items-center ${BAND_LINK}`}>
                    See the history
                </Link>
            </div>
        </>
    );
}

/** The sand band at the bottom of Home. */
export function SyncBand({ children }: { children: ReactNode }) {
    return (
        <Band tone="sand" fade className="gutter flex flex-col gap-8 pt-14 md:min-h-120 md:flex-row-reverse md:items-center md:justify-between lg:gap-16">
            <div className="flex w-full flex-col gap-5 md:max-w-130">{children}</div>
            <Print
                name="griffin"
                alt="A griffin striding forward, claw raised"
                className="mx-auto h-auto w-full max-w-85 md:mx-0 md:w-[42%] md:max-w-125 md:shrink-0"
            />
        </Band>
    );
}
