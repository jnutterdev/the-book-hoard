import { READING_STATUS, type ReadingStatus } from "@/db/schema";
import { STATUS_INFO } from "@/lib/reading-status";

const ICONS: Record<ReadingStatus, string> = {
    [READING_STATUS.wantToRead]: "M4 2h8v12l-4-3-4 3V2Z",
    [READING_STATUS.reading]: "M1 3c3-.7 5-.3 6.4 1v9C6 11.8 4 11.4 1 12V3Zm14 0c-3-.7-5-.3-6.4 1v9c1.4-1.2 3.4-1.6 6.4-1V3Z",
    [READING_STATUS.read]: "m2 8.5 1.6-1.6 3 3L12.5 4 14 5.6l-7.4 7.4L2 8.5Z",
    [READING_STATUS.paused]: "M4 3h3v10H4V3Zm5 0h3v10H9V3Z",
    [READING_STATUS.didNotFinish]: "m3 4.4 1.4-1.4L8 6.6 11.6 3 13 4.4 9.4 8l3.6 3.6-1.4 1.4L8 9.4 4.4 13 3 11.6 6.6 8 3 4.4Z",
    [READING_STATUS.ignored]: "M3 7h10v2H3V7Z",
};

export function StatusIcon({ status }: { status: ReadingStatus }) {
    return (
        <svg viewBox="0 0 16 16" className="size-[0.9em] shrink-0" aria-hidden="true" fill="currentColor">
            <path d={ICONS[status]} />
        </svg>
    );
}

export function StatusChip({ status, className = "" }: { status: ReadingStatus; className?: string }) {
    const { label, chipClass } = STATUS_INFO[status];
    return (
        <span className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-bold whitespace-nowrap ${chipClass} ${className}`}>
            <StatusIcon status={status} />
            {label}
        </span>
    );
}
