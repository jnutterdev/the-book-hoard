"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isCurrent, NAV } from "@/lib/nav";

function NavLinks({ pathname }: { pathname: string | null }) {
    return (
        <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
            {NAV.map((item) => {
                const current = pathname !== null && isCurrent(pathname, item.href);
                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        aria-current={current ? "page" : undefined}
                        className={`flex min-h-11 items-center font-medium underline-offset-6 ${
                            current ? "underline decoration-brand-rubric decoration-3" : "hover:underline"
                        }`}
                    >
                        {item.label}
                    </Link>
                );
            })}
        </nav>
    );
}

/** The header's links on wider screens. MobileNav covers phones. */
export function MainNav() {
    return <NavLinks pathname={usePathname()} />;
}

/** The same links while the current page is still unknown (see MobileNavFallback). */
export function MainNavFallback() {
    return <NavLinks pathname={null} />;
}
