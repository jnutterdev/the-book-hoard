import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { MobileNav, MobileNavFallback } from "./MobileNav";
import { SyncPanel } from "./SyncPanel";

const NAV = [
    { href: "/", label: "Home" },
    { href: "/library", label: "Library" },
    { href: "/lists", label: "Lists" },
    { href: "/import", label: "Import" },
    { href: "/sync", label: "Sync" },
] as const;

export function SiteHeader() {
    return (
        <header className="relative border-b border-brand-line bg-brand-ground">
            <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-2 gap-y-2 sm:gap-x-3 px-6 py-3">
                <div className="flex items-center gap-6">
                    <Link href="/" className="flex shrink-0 items-center gap-2 font-heading text-lg leading-none font-semibold sm:gap-2.5 sm:text-2xl">
                        <Image src="/art/griffin-logo.png" alt="" width={44} height={44} unoptimized className="size-10 border border-brand-text sm:size-11" />
                        <span className="max-[374px]:sr-only">The Book Hoard</span>
                    </Link>
                    <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
                        {NAV.map((item) => (
                            <Link key={item.href} href={item.href} className="text-brand-muted hover:text-brand-text">
                                {item.label}
                            </Link>
                        ))}
                    </nav>
                </div>
                <Suspense fallback={<div className="flex-1" />}>
                    <SyncPanel />
                </Suspense>
                <Suspense fallback={<MobileNavFallback />}>
                    <MobileNav items={NAV} />
                </Suspense>
            </div>
        </header>
    );
}
