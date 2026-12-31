import type { Metadata } from "next";
import Link from "next/link";
import { Band } from "@/components/ui/Band";
import { PageBand } from "@/components/ui/PageBand";
import { BAND_LINK, PAGE_BAND_TITLE } from "@/components/ui/styles";
import { AddBook } from "@/components/add/AddBook";

export const metadata: Metadata = { title: "Add a book" };

export default function AddBookPage() {
    return (
        <main className="flex w-full flex-1 flex-col">
            <PageBand tone="forest" className="flex flex-col items-start gap-4">
                <Link href="/library" className={`flex min-h-11 items-center ${BAND_LINK}`}>
                    All books
                </Link>
                <h1 className={PAGE_BAND_TITLE}>Add a book</h1>
                <p className="max-w-sm text-lg">Look it up on Hardcover first. If it isn&rsquo;t there, type it in.</p>
            </PageBand>
            <Band tone="ground" className="gutter pt-8 pb-16">
                <div className="max-w-3xl">
                    <AddBook />
                </div>
            </Band>
        </main>
    );
}
