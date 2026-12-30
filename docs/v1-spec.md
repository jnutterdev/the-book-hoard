# The Book Hoard: v1 spec

**Goal:** a solid app for daily use. Find a book fast, write reviews and notes here, and trust that sync won't lose or overwrite anything.

**Status:** draft. Written against `main` at `e7776a2`.

## Scope

| # | Work | Why it's in v1 |
|---|---|---|
| 1 | Test setup and sync tests | Sync writes to a real Hardcover account and has no tests |
| 2 | Outbox fixes | Done. Without these, sync could lose edits |
| 3 | Review and notes editor (done) | Text syncs down but can't be seen or edited |
| 4 | Library search (done) | Tabs, sorting, and pages don't find one book quickly |
| 5 | README (done) | It was still the Next.js boilerplate |

### Not in v1

- Logging read dates or progress here. Hardcover owns these; they keep syncing down.
- Goodreads import
- Sending local lists to Hardcover
- Reordering ranked lists that are on Hardcover
- Uploading covers

## 1. Tests

**New dev dependency:** `vitest`. No UI tests in v1.

- Each test file gets its own temporary database through `DATABASE_PATH`, built by running the real migrations. Tests must never open the default database.
- Stub `fetch`. No test calls Hardcover.
- `server-only` needs an alias to an empty module under Vitest.
- Add `"test": "vitest run"` to `package.json`.

**Cover first:**

| Area | Cases |
|---|---|
| `outbox.ts` | Repeated edits merge and keep the first base value; add then remove cancels out; remove then add cancels out |
| `push.ts` | Only we changed it: sent. Only Hardcover changed it: conflict, not overwritten. Both match: nothing sent. Fifth failure: marked failed. Rate limit or network error: stops without using up an attempt |
| `queue.ts` | Discard restores Hardcover's value; keep mine sends; keep theirs applies; keep mine after editing the field again doesn't reopen the conflict |
| `pull.ts` | A pull keeps fields with pending edits; the deletion guard stops a large removal, and confirming lets it through; the cursor only moves on success |
| Here-only books | Never sent |

## 2. Outbox fixes

### Bugs that could happen without the editor (fixed)

The section 1 tests found these. `src/lib/sync/queue.test.ts` covers each one.

1. **A failed edit can be undone without warning.** After five failures an edit moves to "Couldn't send". `pendingFor` only looks at `pending` rows, so the next pull that changes that book replaces the local value with Hardcover's. Retry then has nothing left to send.
2. **The same happens to a failed list add.** When Hardcover's copy of the list changes, the book drops off the list here.
3. **"Keep mine" may not settle a conflict.** If the field was edited again while the conflict was open, `enqueue` keeps that edit's base value instead of Hardcover's, so the next sync opens the same conflict again.

**Fix:** a `failed` row counts as unsent everywhere, so pulls keep it, and editing that record again puts it back in line. Resolving with "keep mine" replaces the base value with Hardcover's.

### Bugs the editor would have exposed (fixed)

`src/lib/sync/long-text.test.ts` covers these, except the page layout.

1. **A review holds up quick edits.** Edits to one book share an outbox row, and `pushEntryUpdate` waits if any field in the row needs approval. Changing a rating and writing a review would leave the rating unsent.
2. **Approval outlives the text it was for.** `enqueue` merges a new edit without clearing `approvedAt`. Approve a review, edit it before the next sync, and the new text goes up unapproved.
3. **Text on a not-yet-sent book is lost.** `enqueue` treats a pending create as sending the whole record, but `insertUserBook` sends only status and rating. The next pull can then replace the local review with Hardcover's empty one.
4. **Long conflicts can't be judged.** The Sync page cuts values at 80 characters, so two long reviews can look the same.
5. **Here-only books ask for approval.** `updateEntry` queues edits for them, so they'd show on the Sync page until a push clears them.
6. **An edit made while a sync is sending was lost.** Found while testing, and possible today for ratings, status, and list names. The outbox row was marked sent even though the value had changed since.

**What changed:**

- Give review and notes one outbox row each, separate from quick edits (status, rating) and from a pending create.
- Editing the text clears `approvedAt` on its row.
- A text row whose book has no Hardcover snapshot yet waits. It doesn't count as a failed attempt.
- If a create turns out to duplicate an entry a pull already brought in, move the unsent text to the kept entry instead of dropping it. If both have unsent text, keep both for review.
- "Keep mine" on a review counts as approval, unless the text was edited after the conflict appeared.
- After sending, anything edited in the meantime stays queued.
- Don't queue edits to here-only books.
- Show full text for review and notes, both in conflicts and before approval.

No schema change.

### How Hardcover handles reviews and notes

Checked against the live API in December 2026, with a test review that has since been removed.

- `review_raw` drops bold and italics. `review_markdown` keeps them, so pulls read that, falling back to `review_raw`.
- It tidies what it's sent: straight quotes become curly, and `*italic*` becomes `_italic_`. `sameWriting` treats those as the same text, so our own reviews don't raise conflicts.
- A review can't be emptied through the API. Empty text, null, and a null `review_slate` are all ignored.
- Private notes come back exactly as sent. Null is ignored, but empty text clears them.

The first sync after this update is a full one, to fetch formatting for books pulled earlier.

## 3. Review and notes editor (done)

On `/books/[id]`, above Reads, for books with a library entry:

- **Review** and **Private notes** sections, each showing its text or an "Add" button.
- Edit opens a textarea with Save and Cancel. No autosave, unlike status and rating.
- Saving empty text clears notes, or a review that was never sent. For a review that's on Hardcover, it says to delete it there.
- If a sync changed the text while the editor was open, saving is refused instead of overwriting it.
- A failed save keeps what was typed and shows the error.
- After saving: "Saved here. Approve it on the Sync page to send it." Here-only books just say "Saved here."
- Plain text display with line breaks kept. No Markdown rendering in v1.

New server actions `setReview` and `setNotes` in `src/app/actions/library.ts`, following `setRating`.

## 4. Library search (done)

- A search box above the tabs on `/library`, stored in the URL as `?q=`.
- Submits on Enter, with a Clear link. It works within the current tab.
- Matches title, subtitle, and authors. Every word must match somewhere; case and accents are ignored, so `le guin dispossessed` works.
- Tabs, sort, and page size keep the search. A new search returns to page 1. Changing the search clears selected books.
- Tab counts stay as totals; the pager shows the number of matches.
- No matches: say so, with a Clear link.

Filter the rows in memory, before sorting and paging. The page already loads them all, so this needs no index or new dependency. Put the matcher in `src/lib/library-search.ts` with its own tests.

## 5. README (done)

- What the app is, and that Hardcover is the source for reads
- Setup: pnpm, Doppler (`library-tracker` / `dev_personal`), `HARDCOVER_API_KEY`, `pnpm db:migrate`
- Where data lives (`~/.local/share/the-book-hoard`) and the overrides: `BOOK_HOARD_DATA_DIR`, `DATABASE_PATH`, `XDG_DATA_HOME`
- Backup and restore: daily automatic copies, the 14 most recent kept, plus how to restore one
- How sync works: pull, then push; approvals; conflicts; the deletion guard

## Order

1. Tests around how sync behaves today
2. Outbox fixes, plus checking how Hardcover handles reviews
3. Review and notes editor
4. Library search (independent, can move earlier)
5. README

One branch and pull request per step, since `main` requires pull requests.

## Done when

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` pass
- [ ] A review written here reaches Hardcover, and the next sync raises no false conflict
- [ ] A rating change syncs while a review on the same book waits for approval
- [ ] Any book can be found from the Library by part of its title or author
- [ ] The README is enough to set up a fresh machine
- [ ] John has used it for a week without needing a workaround

## Open questions

1. Should private notes need approval too? The code holds both today. Default: keep it.
2. Does Hardcover ignore null for ratings, as it does for notes? If so, clearing a rating here never reaches Hardcover.
