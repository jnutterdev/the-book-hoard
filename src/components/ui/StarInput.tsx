"use client";

import { useState } from "react";

const STARS = [1, 2, 3, 4, 5] as const;
const STAR = "M12 2l3 7 7 .6-5.4 4.8L18.4 22 12 17.8 5.6 22l1.8-7.6L2 9.6 9 9z";

function fillClass(star: number, rating: number): string {
    if (rating >= star) return "w-full";
    if (rating >= star - 0.5) return "w-1/2";
    return "w-0";
}

interface Props {
    value: number | null;
    /** Null when the current rating is picked again, which clears it. */
    onChange: (next: number | null) => void;
}

/** Five stars with a button on each half. Halves are 24px wide, the smallest WCAG 2.2 allows. */
export function StarInput({ value, onChange }: Props) {
    const [preview, setPreview] = useState<number | null>(null);
    const shown = preview ?? value ?? 0;

    return (
        <div role="group" aria-label="Your rating" className="-ml-2 flex" onMouseLeave={() => setPreview(null)}>
            {STARS.map((star) => (
                <span key={star} className="relative block h-11 w-12">
                    <svg viewBox="0 0 24 24" className="absolute top-1.5 left-2 size-8 text-brand-text" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                        <path d={STAR} />
                    </svg>
                    <span className={`absolute inset-y-0 left-0 overflow-hidden text-brand-rubric ${fillClass(star, shown)}`}>
                        <svg viewBox="0 0 24 24" className="absolute top-1.5 left-2 size-8" fill="currentColor" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                            <path d={STAR} />
                        </svg>
                    </span>
                    {[star - 0.5, star].map((rating, half) => (
                        <button
                            key={rating}
                            type="button"
                            aria-label={`Rate ${rating} ${rating === 1 ? "star" : "stars"}`}
                            aria-pressed={rating === value}
                            onMouseEnter={() => setPreview(rating)}
                            onFocus={() => setPreview(rating)}
                            onBlur={() => setPreview(null)}
                            onClick={() => {
                                // So clearing a rating shows empty stars right away.
                                setPreview(null);
                                onChange(rating === value ? null : rating);
                            }}
                            className={`absolute inset-y-0 w-6 cursor-pointer ${half === 0 ? "left-0" : "right-0"}`}
                        />
                    ))}
                </span>
            ))}
        </div>
    );
}
