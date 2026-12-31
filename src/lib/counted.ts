/** "1 book" or "3 books". Only for words that just add an s. */
export function counted(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
}
