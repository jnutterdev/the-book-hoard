export interface NavItem {
    href: string;
    label: string;
}

export const NAV: readonly NavItem[] = [
    { href: "/", label: "Home" },
    { href: "/library", label: "Library" },
    { href: "/lists", label: "Lists" },
    { href: "/import", label: "Import" },
    { href: "/sync", label: "Sync" },
];

/** Whether a page belongs to a menu item. A list's own page counts as Lists, for example. */
export function isCurrent(pathname: string, href: string): boolean {
    return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
