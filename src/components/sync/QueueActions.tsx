"use client";

import { useState, useTransition } from "react";
import {
    approveChange,
    discardChange,
    resolveConflict,
    retryChange,
    startSending,
    type QueueResult,
} from "@/app/actions/queue";
import { ErrorText } from "@/components/ui/ErrorText";
import { PRIMARY, SECONDARY } from "@/components/ui/styles";


interface Choice {
    label: string;
    primary?: boolean;
    act: () => Promise<QueueResult>;
}

function Choices({ choices }: { choices: Choice[] }) {
    const [pending, startTransition] = useTransition();
    const [error, setError] = useState<string | null>(null);

    return (
        <div className="flex flex-col gap-1 sm:items-end">
            <div className="flex gap-2">
                {choices.map((choice) => (
                    <button
                        key={choice.label}
                        type="button"
                        disabled={pending}
                        className={choice.primary ? PRIMARY : SECONDARY}
                        onClick={() =>
                            startTransition(async () => {
                                const result = await choice.act();
                                setError(result.ok ? null : result.error);
                            })
                        }
                    >
                        {choice.label}
                    </button>
                ))}
            </div>
            <ErrorText>{error}</ErrorText>
        </div>
    );
}

export function ApprovalChoices({ id }: { id: string }) {
    return (
        <Choices
            choices={[
                { label: "Approve", primary: true, act: () => approveChange(id) },
                { label: "Discard", act: () => discardChange(id) },
            ]}
        />
    );
}

export function FailedChoices({ id }: { id: string }) {
    return (
        <Choices
            choices={[
                { label: "Retry", primary: true, act: () => retryChange(id) },
                { label: "Discard", act: () => discardChange(id) },
            ]}
        />
    );
}

export function DiscardChoice({ id }: { id: string }) {
    return <Choices choices={[{ label: "Discard", act: () => discardChange(id) }]} />;
}

export function ConflictChoices({ id }: { id: string }) {
    return (
        <Choices
            choices={[
                { label: "Keep mine", primary: true, act: () => resolveConflict(id, "local") },
                { label: "Keep theirs", act: () => resolveConflict(id, "remote") },
            ]}
        />
    );
}

export function StartSendingButton({ count }: { count: number }) {
    const [pending, startTransition] = useTransition();
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    return (
        <div className="flex flex-col items-start gap-2">
            <button
                type="button"
                disabled={pending}
                className={PRIMARY}
                onClick={() =>
                    startTransition(async () => {
                        const result = await startSending();
                        setError(result.state === "error" ? result.message : null);
                        if (result.state === "ok") setMessage(result.summary);
                        else if (result.state === "busy") setMessage("A sync is already running; it'll send on the next one.");
                    })
                }
            >
                {pending ? "Sending…" : `Start sending to Hardcover (${count})`}
            </button>
            {message ? <p>{message}</p> : null}
            <ErrorText>{error}</ErrorText>
        </div>
    );
}
