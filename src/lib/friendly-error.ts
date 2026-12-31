import { HardcoverError } from "@/lib/hardcover/client";

/** An error as one line to show on the page. */
export function friendlyError(error: unknown): string {
    if (error instanceof HardcoverError) {
        if (error.kind === "rate_limited") return "Hardcover is rate limiting us. Try again in a minute.";
        if (error.kind === "network") return "Couldn't reach Hardcover.";
        if (error.kind === "unauthorized" || error.kind === "missing_token") return "Hardcover rejected the API key.";
    }
    return error instanceof Error ? error.message : "Something went wrong";
}
