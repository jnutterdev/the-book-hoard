"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { uploadStoryGraph } from "@/app/actions/import";
import { ErrorText } from "@/components/ui/ErrorText";
import { CARD, PRIMARY } from "@/components/ui/styles";

export function UploadForm() {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [error, setError] = useState<string | null>(null);

    return (
        <form
            className={`flex flex-col gap-5 p-5 ${CARD}`}
            action={(formData) =>
                startTransition(async () => {
                    setError(null);
                    const result = await uploadStoryGraph(formData);
                    if (result.ok) router.push(`/import/${result.importId}`);
                    else setError(result.error);
                })
            }
        >
            <label className="flex flex-col gap-2">
                <span className="font-semibold">StoryGraph export (.csv)</span>
                <input
                    type="file"
                    name="file"
                    accept=".csv,text/csv"
                    required
                    disabled={pending}
                    className="w-full min-w-0 text-brand-soft file:mr-3 file:min-h-11 file:cursor-pointer file:border file:border-solid file:border-brand-text file:bg-brand-ground file:px-4 file:font-semibold file:text-brand-text"
                />
            </label>
            <div className="flex flex-wrap items-center gap-3">
                <button
                    type="submit"
                    disabled={pending}
                    className={PRIMARY}
                >
                    {pending ? "Matching…" : "Upload and match"}
                </button>
                {pending ? (
                    <span className="flex items-center gap-2 text-brand-soft" role="status">
                        <span className="size-3.5 shrink-0 motion-safe:animate-spin rounded-full border-2 border-brand-line-strong border-t-brand-accent" />
                        Looking books up on Hardcover. This can take a minute.
                    </span>
                ) : null}
            </div>
            <ErrorText className="">{error}</ErrorText>
            <p className="text-brand-soft">
                Nothing changes until you review the matches and hit Import. Your file stays on this computer.
            </p>
        </form>
    );
}
