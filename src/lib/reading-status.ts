import { READING_STATUS, type ReadingStatus } from "@/db/schema";

interface StatusInfo {
    label: string;
    /** Full class names, so Tailwind can see them. */
    chipClass: string;
}

export const STATUS_INFO: Record<ReadingStatus, StatusInfo> = {
    [READING_STATUS.wantToRead]: { label: "Want to read", chipClass: "border-brand-text bg-status-want text-brand-text" },
    [READING_STATUS.reading]: { label: "Reading", chipClass: "border-brand-text bg-status-reading text-brand-text" },
    [READING_STATUS.read]: { label: "Read", chipClass: "border-status-read bg-status-read text-brand-surface" },
    [READING_STATUS.paused]: { label: "Paused", chipClass: "border-brand-text bg-status-paused text-brand-text" },
    [READING_STATUS.didNotFinish]: { label: "Did not finish", chipClass: "border-brand-text bg-brand-surface text-brand-text" },
    [READING_STATUS.ignored]: { label: "Ignored", chipClass: "border-dashed border-brand-line-strong bg-transparent text-brand-muted" },
};

export const STATUS_ORDER: ReadingStatus[] = [
    READING_STATUS.reading,
    READING_STATUS.wantToRead,
    READING_STATUS.read,
    READING_STATUS.paused,
    READING_STATUS.didNotFinish,
    READING_STATUS.ignored,
];

export function parseStatus(value: string | undefined): ReadingStatus | null {
    const n = Number(value);
    return STATUS_ORDER.find((status) => status === n) ?? null;
}
