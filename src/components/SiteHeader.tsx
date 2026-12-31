import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { MainNav, MainNavFallback } from "./MainNav";
import { MobileNav, MobileNavFallback } from "./MobileNav";
import { SyncPanel } from "./SyncPanel";

export function SiteHeader() {
    return (
        <header className="relative z-20">
            <div className="gutter flex flex-wrap items-center gap-2 py-3 sm:gap-x-3 md:py-4">
                <div className="flex items-center gap-6">
                    <Link href="/" className="flex shrink-0 items-center gap-2 font-heading text-lg leading-none font-semibold sm:gap-2.5 sm:text-2xl">
                        <Image src="/art/griffin-logo.png" alt="" width={44} height={44} unoptimized className="size-10 border border-brand-text sm:size-11" />
                        <span className="flex flex-col gap-1 max-[374px]:sr-only">
                            The Book Hoard
                            <span className="hidden font-sans text-xs leading-none font-normal lg:block">A very organized pile</span>
                        </span>
                    </Link>
                    <Suspense fallback={<MainNavFallback />}>
                        <MainNav />
                    </Suspense>
                </div>
                <Suspense fallback={<div className="flex-1" />}>
                    <SyncPanel />
                </Suspense>
                <Suspense fallback={<MobileNavFallback />}>
                    <MobileNav />
                </Suspense>
            </div>
        </header>
    );
}
