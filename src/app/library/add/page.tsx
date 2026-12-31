import type { Metadata } from "next";
import Link from "next/link";
import { PAGE_TITLE } from "@/components/ui/styles";
import { AddBook } from "@/components/add/AddBook";

export const metadata: Metadata = { title: "Add a book" };

export default function AddBookPage() {
    return (
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
            <Link href="/library" className="self-start text-sm text-brand-muted hover:text-brand-text">
                ← Library
            </Link>
            <div>
                <h1 className={PAGE_TITLE}>Add a book</h1>
                <p className="text-brand-muted">Look it up on Hardcover first. If it isn&rsquo;t there, type it in.</p>
            </div>
            <AddBook />
        </main>
    );
}
