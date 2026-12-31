import type { ComponentPropsWithoutRef } from "react";

/** An error message. Red alone doesn't say "error", so it always has an icon too. */
export function ErrorText({ className = "text-sm", children, ...rest }: ComponentPropsWithoutRef<"p">) {
    if (!children) return null;
    return (
        <p className={`flex items-start gap-1.5 text-brand-danger ${className}`} {...rest}>
            <svg viewBox="0 0 16 16" className="mt-[0.2em] size-[1em] shrink-0" aria-hidden="true" fill="currentColor">
                <path d="M8 1 15.5 14.5H.5L8 1Zm-.9 5v4h1.8V6H7.1Zm0 5v1.8h1.8V11H7.1Z" fillRule="evenodd" />
            </svg>
            <span className="min-w-0 wrap-anywhere">{children}</span>
        </p>
    );
}
