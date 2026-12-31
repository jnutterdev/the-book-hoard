import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { appMeta } from "@/db/schema";
import type { Tx } from "@/lib/outbox";
import { HardcoverError, hardcoverRequest } from "./client";

const ACCOUNT_KEY = "hardcover_user_id";

export interface HardcoverUser {
    id: number;
    username: string;
}

const ME_QUERY = /* GraphQL */ `
    query Me {
        me {
            id
            username
        }
    }
`;

/** `me` is a list on Hardcover; a valid token always yields exactly one user. */
export async function getMe(): Promise<HardcoverUser> {
    const data = await hardcoverRequest<{ me: HardcoverUser[] }>(ME_QUERY);
    const [user] = data.me;
    if (!user) {
        throw new HardcoverError("unauthorized", "Token is not associated with a user");
    }
    return user;
}

function savedAccountId(): string | null {
    return db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, ACCOUNT_KEY)).get()?.value ?? null;
}

/**
 * The key's account, once it's known to be the one this library syncs with.
 * Call it before saving anything from Hardcover or sending anything to it.
 */
export async function getLibraryAccount(): Promise<HardcoverUser> {
    const user = await getMe();
    const saved = savedAccountId();
    if (saved !== null && saved !== String(user.id)) {
        throw new HardcoverError(
            "wrong_account",
            `The API key is for @${user.username}, but this library belongs to a different Hardcover account.`,
        );
    }
    return user;
}

/** Ties this library to an account for good. Save it along with the first books, so they can't arrive without it. */
export function rememberAccount(tx: Tx, user: HardcoverUser): void {
    tx.insert(appMeta)
        .values({ key: ACCOUNT_KEY, value: String(user.id) })
        .onConflictDoNothing({ target: appMeta.key })
        .run();
}

export type HardcoverConnection =
    | { state: "connected"; user: HardcoverUser }
    | { state: "error"; kind: HardcoverError["kind"]; message: string };

export async function checkHardcoverConnection(): Promise<HardcoverConnection> {
    try {
        return { state: "connected", user: await getLibraryAccount() };
    } catch (error) {
        if (error instanceof HardcoverError) {
            return { state: "error", kind: error.kind, message: error.message };
        }
        throw error;
    }
}
