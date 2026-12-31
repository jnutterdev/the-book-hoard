import { connection } from "next/server";
import { ErrorText } from "@/components/ui/ErrorText";
import { Section } from "@/components/ui/Section";
import { BACKUPS_KEPT, getBackupSummary } from "@/lib/backup";

export async function BackupStatus() {
    await connection();
    const { folder, count, latestAt, error } = await getBackupSummary();
    const latest = latestAt
        ? new Date(latestAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })
        : null;

    return (
        <Section title="Backups">
            {error ? (
                <ErrorText className="font-semibold">The last backup didn&rsquo;t work: {error}</ErrorText>
            ) : null}
            <p>
                {latest ? `Last saved ${latest}. ${count} of up to ${BACKUPS_KEPT} kept.` : "No backups yet."}
            </p>
            <p className="wrap-anywhere">
                The app saves a copy of your library once a day, in {folder}
            </p>
        </Section>
    );
}
