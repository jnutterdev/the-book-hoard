import type { ReactNode } from "react";

export type BandTone = "ground" | "forest" | "moss" | "sand" | "ink";

/** Full class names, so Tailwind can see them. Moss and sand only pass contrast with ink text. */
const TONES: Record<BandTone, { band: string; edge: string }> = {
    ground: { band: "bg-brand-ground text-brand-text", edge: "text-brand-ground" },
    forest: { band: "bg-brand-forest text-brand-surface [--focus-ring:var(--color-brand-surface)]", edge: "text-brand-forest" },
    moss: { band: "ink-tones bg-brand-moss text-brand-text", edge: "text-brand-moss" },
    sand: { band: "ink-tones bg-brand-sand text-brand-text", edge: "text-brand-sand" },
    ink: { band: "bg-brand-text text-brand-surface [--focus-ring:var(--color-brand-surface)]", edge: "text-brand-text" },
};

const EDGES: Record<BandTone, string> = {
    forest: "M0 40V16L130 8 290 24 430 14 590 28 740 10 880 20 1030 6 1190 22 1330 12 1440 24V40Z",
    moss: "M0 40V18L100 26 230 10 370 22 500 14 650 28 790 16 930 6 1070 20 1200 28 1340 14 1440 20V40Z",
    sand: "M0 40V12L120 24 260 16 400 6 540 22 680 12 830 28 970 18 1110 8 1250 26 1370 14 1440 22V40Z",
    ink: "M0 40V26L150 12 280 22 440 8 600 24 750 14 910 28 1060 12 1210 26 1350 16 1440 28V40Z",
    ground: "M0 40V20L160 28 300 12 450 22 620 10 780 26 930 16 1080 30 1220 14 1360 22 1440 8V40Z",
};

/** The torn top edge of a band. It sits just above its parent, which has to be `relative`. */
export function TornEdge({ tone }: { tone: BandTone }) {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 1440 40"
            preserveAspectRatio="none"
            className={`pointer-events-none absolute bottom-[calc(100%-2px)] left-0 h-8 w-full ${TONES[tone].edge}`}
        >
            <path d={EDGES[tone]} fill="currentColor" />
        </svg>
    );
}

interface Props {
    tone: BandTone;
    /** Off for the first thing on a page, which has nothing above it to tear from. */
    torn?: boolean;
    /** Adds a strip of halftone dots below the content, where it can't sit behind text. */
    fade?: boolean;
    className?: string;
    children: ReactNode;
}

/** A full-width strip of color with a torn top edge. */
export function Band({ tone, torn = true, fade = false, className = "", children }: Props) {
    return (
        <div className={`grain relative ${TONES[tone].band}`}>
            {torn ? <TornEdge tone={tone} /> : null}
            <div className={`relative ${className}`}>{children}</div>
            {fade ? <div aria-hidden="true" className="dot-fade h-40 bg-brand-text opacity-25" /> : null}
        </div>
    );
}
