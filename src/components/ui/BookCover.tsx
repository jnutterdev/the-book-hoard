"use client";

import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { coverArt } from "@/lib/cover-art";

export interface CoverBook {
    /** The book's own id, not its library entry's or list item's, so it gets the same print everywhere. */
    bookId: string;
    title: string;
    authors: string[];
    coverUrl: string | null;
}

interface SizeInfo {
    width: number;
    cover: string;
    print: string;
    /** Set on sizes big enough to carry the title. */
    label?: { box: string; title: string; author: string };
}

/** Each width has its own cut of every print in public/art/covers. The two largest share one. */
const SIZES = {
    table: { width: 40, cover: "h-15 w-10 object-cover", print: "h-15 w-10" },
    card: { width: 64, cover: "h-24 w-16 object-cover", print: "h-24 w-16" },
    strip: {
        width: 176,
        cover: "h-66 w-44 object-cover",
        print: "h-66 w-44",
        label: { box: "gap-1 p-2.5", title: "line-clamp-3 text-xl", author: "line-clamp-1 text-xs" },
    },
    page: {
        width: 176,
        cover: "h-auto w-40 sm:w-44",
        print: "h-66 w-44",
        label: { box: "gap-1 p-3", title: "line-clamp-4 text-2xl", author: "line-clamp-2 text-sm" },
    },
} satisfies Record<string, SizeInfo>;

interface Props {
    book: CoverBook;
    size: keyof typeof SIZES;
    /** Only needed where the title isn't already next to the cover. */
    alt?: string;
    className?: string;
    style?: CSSProperties;
}

/** A book's own cover, or a medieval print when it has none or the cover won't load. */
export function BookCover({ book, size, alt = "", className = "", style }: Props) {
    // Remembers which link failed, so a new cover from a later sync gets its own try.
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    const info: SizeInfo = SIZES[size];
    const height = info.width * 1.5;

    if (book.coverUrl && book.coverUrl !== failedUrl) {
        return (
            <Image
                src={book.coverUrl}
                alt={alt}
                width={info.width}
                height={height}
                onError={() => setFailedUrl(book.coverUrl)}
                className={`shrink-0 ${info.cover} ${className}`}
                style={style}
            />
        );
    }

    const { print, tone } = coverArt(book.bookId);
    return (
        // Decoration: the title is always beside it as real text.
        <span
            aria-hidden="true"
            className={`relative block shrink-0 overflow-hidden text-left text-brand-text outline-1 -outline-offset-1 outline-brand-text ${info.print} ${tone} ${className}`}
            style={style}
        >
            {/* Already at its finished size: resizing a dot screen makes it muddy. */}
            <Image src={`/art/covers/${print}-${info.width}.webp`} alt="" width={info.width} height={height} unoptimized className="size-full" />
            {info.label ? (
                <span className={`absolute inset-x-0 bottom-0 flex flex-col border border-brand-text bg-brand-surface ${info.label.box}`}>
                    <span className={`font-heading leading-none font-semibold wrap-anywhere ${info.label.title}`}>{book.title}</span>
                    {book.authors.length > 0 ? <span className={`leading-tight ${info.label.author}`}>{book.authors.join(", ")}</span> : null}
                </span>
            ) : null}
        </span>
    );
}
