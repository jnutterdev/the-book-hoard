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
        <header className="relative border-b border-brand-line bg-brand-crust/60">
            <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3">
                <div className="flex items-center gap-6">
                    <Link href="/" className="flex shrink-0 items-center gap-2 font-extrabold">
                        <Image src="/art/dragon-head.png" alt="" width={32} height={30} className="h-auto w-8" />
                        <span className="max-[359px]:sr-only">The Book Hoard</span>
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
