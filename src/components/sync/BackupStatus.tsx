import { connection } from "next/server";
import { ErrorText } from "@/components/ui/ErrorText";
import { SECTION_TITLE } from "@/components/ui/styles";
import { BACKUPS_KEPT, getBackupSummary } from "@/lib/backup";

export async function BackupStatus() {
    await connection();
    const { folder, count, latestAt, error } = await getBackupSummary();
    const latest = latestAt
        ? new Date(latestAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })
        : null;

    return (
        <section className="flex flex-col gap-2 border border-brand-line bg-brand-surface p-4">
            <h2 className={SECTION_TITLE}>Backups</h2>
            {error ? (
                <ErrorText className="font-bold wrap-anywhere">The last backup didn&rsquo;t work: {error}</ErrorText>
            ) : null}
            <p className="text-brand-soft">
                {latest ? `Last saved ${latest}. ${count} of up to ${BACKUPS_KEPT} kept.` : "No backups yet."}
            </p>
            <p className="text-sm wrap-anywhere text-brand-muted">
                The app saves a copy of your library once a day, in {folder}
            </p>
        </section>
    );
}
