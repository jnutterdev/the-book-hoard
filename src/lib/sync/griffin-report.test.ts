import { describe, expect, it } from "vitest";
import type { HardcoverConnection } from "@/lib/hardcover/me";
import { griffinReport, timeAgo } from "./griffin-report";

const NOW = Date.parse("2026-12-31T12:00:00Z");
const SYNCED = "2026-12-31T11:48:00Z";
const OK: HardcoverConnection = { state: "connected", user: { id: 1, username: "reader" } };
const EMPTY = { waiting: [], needsApproval: [], failed: [], conflicts: [] };
const GOOD_RUN = { finishedAt: SYNCED, stats: null, error: null, errorDetail: null };
const SYNCED_STATUS = { running: false, lastRun: GOOD_RUN, lastSuccessAt: SYNCED };

function broken(kind: Extract<HardcoverConnection, { state: "error" }>["kind"]): HardcoverConnection {
    return { state: "error", kind, message: "Something broke." };
}

describe("griffinReport", () => {
    it("says the griffin is back after a good sync", () => {
        expect(griffinReport(OK, SYNCED_STATUS, EMPTY, NOW)).toEqual({
            title: "The griffin is back from Hardcover",
            detail: "Connected as @reader. Last synced 12 minutes ago. Nothing is waiting to be sent.",
            canSync: true,
        });
    });

    it("never says it's back when something is wrong", () => {
        const failed = { ...SYNCED_STATUS, lastRun: { ...GOOD_RUN, error: "Couldn't reach Hardcover." } };
        const reports = [
            ...(["missing_token", "unauthorized", "wrong_account", "rate_limited", "network", "http", "graphql"] as const).map((kind) =>
                griffinReport(broken(kind), SYNCED_STATUS, EMPTY, NOW),
            ),
            griffinReport(OK, failed, EMPTY, NOW),
            griffinReport(OK, { ...SYNCED_STATUS, running: true }, EMPTY, NOW),
            griffinReport(OK, { running: false, lastRun: null, lastSuccessAt: null }, EMPTY, NOW),
        ];
        for (const report of reports) expect(report.title).not.toContain("back from");
    });

    it("only hides the sync button when the key is the problem", () => {
        expect(griffinReport(broken("missing_token"), SYNCED_STATUS, EMPTY, NOW).canSync).toBe(false);
        expect(griffinReport(broken("unauthorized"), SYNCED_STATUS, EMPTY, NOW).canSync).toBe(false);
        expect(griffinReport(broken("wrong_account"), SYNCED_STATUS, EMPTY, NOW).canSync).toBe(false);
        expect(griffinReport(broken("network"), SYNCED_STATUS, EMPTY, NOW).canSync).toBe(true);
    });

    it("ends an error with a period before saying more", () => {
        const down: HardcoverConnection = { state: "error", kind: "network", message: "Could not reach Hardcover" };
        expect(griffinReport(down, SYNCED_STATUS, EMPTY, NOW).detail).toBe("Could not reach Hardcover. Last synced 12 minutes ago.");
    });

    it("counts what still needs doing", () => {
        const queue = { waiting: [1, 2], needsApproval: [1], failed: [1], conflicts: [] };
        expect(griffinReport(OK, SYNCED_STATUS, queue, NOW).detail).toContain(
            "1 change needs a decision from you, 1 change couldn't be sent, and 2 changes are waiting to be sent.",
        );
    });
});

describe("timeAgo", () => {
    it.each([
        ["2026-12-31T11:59:40Z", "just now"],
        ["2026-12-31T11:59:00Z", "1 minute ago"],
        ["2026-12-31T09:30:00Z", "2 hours ago"],
        ["2026-12-28T12:00:00Z", "3 days ago"],
    ])("%s is %s", (iso, expected) => {
        expect(timeAgo(iso, NOW)).toBe(expected);
    });
});
