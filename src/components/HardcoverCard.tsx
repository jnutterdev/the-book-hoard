import Link from "next/link";
import { connection } from "next/server";
import { SECTION_TITLE } from "@/components/ui/styles";
import { checkHardcoverConnection, type HardcoverConnection } from "@/lib/hardcover/me";

interface CardContent {
    headline: string;
    detail: string;
}

function describe(connectionState: HardcoverConnection): CardContent {
    if (connectionState.state === "connected") {
        return {
            headline: `Connected as @${connectionState.user.username}`,
            detail: "The app can reach your Hardcover library.",
        };
    }

    switch (connectionState.kind) {
        case "missing_token":
            return {
                headline: "No API key",
                detail: "Add HARDCOVER_API_KEY to Doppler (library-tracker / dev_personal), then restart pnpm dev.",
            };
        case "unauthorized":
            return {
                headline: "Key rejected",
                detail: "Hardcover tokens expire. Make a new one in your Hardcover account settings and update Doppler.",
            };
        case "rate_limited":
            return { headline: "Taking a breather", detail: connectionState.message };
        default:
            return { headline: "Hardcover isn't answering", detail: connectionState.message };
    }
}

function CardShell({ headline, detail }: CardContent) {
    return (
        <Link href="/sync" className="flex flex-col gap-2 border border-brand-line bg-brand-surface p-6 transition hover:border-brand-accent">
            <h2 className={SECTION_TITLE}>Hardcover</h2>
            <p className="text-lg font-bold">{headline}</p>
            <p className="text-brand-muted">{detail}</p>
        </Link>
    );
}

export async function HardcoverCard() {
    // Without this, the missing-token branch never fetches and would be prerendered at build.
    await connection();
    const content = describe(await checkHardcoverConnection());
    return <CardShell {...content} />;
}

export function HardcoverCardFallback() {
    return <CardShell headline="Checking…" detail="Knocking on Hardcover's door." />;
}
