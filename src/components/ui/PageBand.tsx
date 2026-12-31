import type { ReactNode } from "react";
import { Print } from "./Print";

/** Full class names, so Tailwind can see them. */
const TONES = {
    forest: {
        band: "bg-brand-forest text-brand-surface before:bg-brand-forest [--focus-ring:var(--color-brand-surface)]",
        frame: "-top-96",
        art: "-bottom-[12%] h-auto w-[118%] max-w-none opacity-55 md:w-[62%] md:max-w-215 md:opacity-100",
        print: "dragon",
    },
    moss: {
        band: "ink-tones bg-brand-moss text-brand-text before:bg-brand-moss",
        // Ink on ink is hard to read, so this print stays below the header, and off phones.
        frame: "top-0",
        art: "bottom-0 hidden object-contain object-bottom md:right-[5%] md:block md:h-full md:max-h-102 md:w-[42%] md:max-w-140",
        print: "scholar",
    },
    sand: {
        band: "ink-tones bg-brand-sand text-brand-text before:bg-brand-sand",
        // Taller than the band, so the torn edge cuts it off. Off phones, like the scholar.
        frame: "top-0",
        art: "top-0 hidden h-auto md:right-[5%] md:block md:w-[42%] md:max-w-125",
        print: "griffin",
    },
} as const;

interface Props {
    tone: keyof typeof TONES;
    className?: string;
    children: ReactNode;
}

/**
 * The band at the top of a page. It reaches up behind the site header, which
 * changes its own colors to match (see band-tones.css).
 */
export function PageBand({ tone, className = "", children }: Props) {
    const { band, frame, art, print } = TONES[tone];
    return (
        <div
            data-page-band={tone}
            className={`grain relative before:grain before:absolute before:inset-x-0 before:bottom-full before:h-96 ${band}`}
        >
            <div aria-hidden="true" className={`pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden ${frame}`}>
                <Print name={print} alt="" className={`absolute right-0 ${art}`} />
            </div>
            <div className={`gutter relative pt-8 pb-20 md:pt-12 md:pb-24 ${className}`}>{children}</div>
        </div>
    );
}
