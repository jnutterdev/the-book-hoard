"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export interface NavItem {
    href: string;
    label: string;
}

const BUTTON =
    "flex size-9 items-center justify-center border border-brand-line-strong text-brand-text hover:bg-brand-surface";

function MenuIcon({ open }: { open: boolean }) {
    return (
        <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 5h14M3 10h14M3 15h14" />}
        </svg>
    );
}

/**
 * Stand-in while the menu waits for the URL: on routes with a dynamic param
 * (like /lists/[id]) `usePathname` only resolves at request time.
 */
export function MobileNavFallback() {
    return (
        <div className="md:hidden">
            <button type="button" disabled aria-label="Open menu" className={BUTTON}>
                <MenuIcon open={false} />
            </button>
        </div>
    );
}

function isCurrent(pathname: string, href: string): boolean {
    return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** The menu button and drop-down for small screens. Closes on navigation and Escape. */
export function MobileNav({ items }: { items: readonly NavItem[] }) {
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const [openedOn, setOpenedOn] = useState(pathname);

    // Navigating closes the menu.
    if (pathname !== openedOn) {
        setOpenedOn(pathname);
        setOpen(false);
    }

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") setOpen(false);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open]);

    return (
        <div className="md:hidden">
            <button
                type="button"
                aria-expanded={open}
                aria-controls="mobile-nav"
                aria-label={open ? "Close menu" : "Open menu"}
                onClick={() => setOpen(!open)}
                className={BUTTON}
            >
                <MenuIcon open={open} />
            </button>
            {open ? (
                <nav
                    id="mobile-nav"
                    aria-label="Main"
                    className="absolute inset-x-0 top-full z-30 border-b border-brand-line bg-brand-surface px-6 py-2 shadow-xl"
                >
                    <ul className="flex flex-col">
                        {items.map((item) => (
                            <li key={item.href}>
                                <Link
                                    href={item.href}
                                    aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
                                    className={`block py-3 text-base ${isCurrent(pathname, item.href) ? "font-bold underline decoration-brand-rubric decoration-3 underline-offset-6" : "text-brand-soft hover:text-brand-text"}`}
                                >
                                    {item.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </nav>
            ) : null}
        </div>
    );
}
