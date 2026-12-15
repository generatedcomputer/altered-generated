/** The page that holds the entry at `index`. An empty list still has one page. */
export const pageAt = <T>(entries: readonly T[], index: number, size: number) => {
    const page = Math.floor(index / size)
    return {
        page,
        count: Math.max(1, Math.ceil(entries.length / size)),
        entries: entries.slice(page * size, (page + 1) * size)
    }
}

/** The page `delta` away, going round at both ends, so one step back from the first is the last. */
export const turnPage = (page: number, count: number, delta: 1 | -1) =>
    (page + delta + count) % count
