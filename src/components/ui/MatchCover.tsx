"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * A possible match's cover, for Import and Add a book. With no cover it says so
 * plainly: the cover helps confirm it's the right book there, and one of
 * BookCover's prints could pass for a real match.
 */
export function MatchCover({ url }: { url: string | null }) {
    const [failedUrl, setFailedUrl] = useState<string | null>(null);

    if (url && url !== failedUrl) {
        return (
            <Image src={url} alt="" width={48} height={72} onError={() => setFailedUrl(url)} className="h-18 w-12 shrink-0 object-cover" />
        );
    }
    return (
        <span className="flex h-18 w-12 shrink-0 items-center justify-center border border-dashed border-brand-line-strong bg-brand-ground text-center text-xs leading-tight text-brand-muted">
            No cover
        </span>
    );
}
