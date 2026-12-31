"use client";

import { setHidden, setOwned, setRating, setStatus } from "@/app/actions/library";
import { ErrorText } from "@/components/ui/ErrorText";
import { StarInput } from "@/components/ui/StarInput";
import { StatusIcon } from "@/components/ui/StatusChip";
import { PICK, PICKED, SECONDARY } from "@/components/ui/styles";
import type { ReadingStatus } from "@/db/schema";
import { useInstantEdit } from "./use-instant-edit";

export interface StatusOption {
    value: ReadingStatus;
    label: string;
    chipClass: string;
}

interface Props {
    entryId: string;
    status: ReadingStatus;
    rating: number | null;
    owned: boolean;
    hidden: boolean;
    statusOptions: StatusOption[];
}

function StatusPicker({ entryId, status, options }: { entryId: string; status: ReadingStatus; options: StatusOption[] }) {
    const edit = useInstantEdit(status, (next: ReadingStatus) => setStatus(entryId, next));
    return (
        <div className="flex flex-col gap-2">
            <p className="font-semibold">Status</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Reading status">
                {options.map((option) => {
                    const active = option.value === edit.value;
                    return (
                        <button
                            key={option.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => !active && edit.change(option.value)}
                            className={active ? `${PICKED} ${option.chipClass}` : PICK}
                        >
                            {active ? <StatusIcon status={option.value} /> : null}
                            {option.label}
                        </button>
                    );
                })}
            </div>
            <ErrorText>{edit.error}</ErrorText>
        </div>
    );
}

function StarRating({ entryId, rating }: { entryId: string; rating: number | null }) {
    const edit = useInstantEdit(rating, (next: number | null) => setRating(entryId, next));
    return (
        <div className="flex flex-col gap-1">
            <p className="font-semibold">Your rating</p>
            <div className="flex flex-wrap items-center gap-x-3">
                <StarInput value={edit.value} onChange={edit.change} />
                <span>{edit.value === null ? "Not rated" : `${edit.value} of 5`}</span>
            </div>
            <ErrorText>{edit.error}</ErrorText>
        </div>
    );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            onClick={() => onChange(!checked)}
            className="flex min-h-11 items-center gap-3 self-start font-semibold"
        >
            <span
                className={`flex h-6 w-11 items-center p-0.5 transition ${checked ? "justify-end bg-brand-accent" : "justify-start bg-brand-line-strong"}`}
            >
                <span className="size-5 bg-brand-surface" />
            </span>
            {label}
        </button>
    );
}

function OwnedSwitch({ entryId, owned }: { entryId: string; owned: boolean }) {
    const edit = useInstantEdit(owned, (next: boolean) => setOwned(entryId, next));
    return (
        <div className="flex flex-col gap-1">
            <Switch checked={edit.value} onChange={edit.change} label="I own a copy" />
            <ErrorText>{edit.error}</ErrorText>
        </div>
    );
}

function HideButton({ entryId, hidden }: { entryId: string; hidden: boolean }) {
    const edit = useInstantEdit(hidden, (next: boolean) => setHidden(entryId, next));
    return (
        <div className="flex flex-col gap-1">
            <button
                type="button"
                onClick={() => edit.change(!edit.value)}
                className={`self-start ${SECONDARY}`}
            >
                {edit.value ? "Unhide" : "Hide from my library"}
            </button>
            <p className="text-sm text-brand-soft">
                {edit.value
                    ? "Hidden here only. It's still on Hardcover."
                    : "Hiding only affects this app. Nothing changes on Hardcover."}
            </p>
            <ErrorText>{edit.error}</ErrorText>
        </div>
    );
}

export function EntryControls({ entryId, status, rating, owned, hidden, statusOptions }: Props) {
    return (
        <div className="flex flex-col gap-5">
            <StatusPicker entryId={entryId} status={status} options={statusOptions} />
            <StarRating entryId={entryId} rating={rating} />
            <OwnedSwitch entryId={entryId} owned={owned} />
            <HideButton entryId={entryId} hidden={hidden} />
        </div>
    );
}
