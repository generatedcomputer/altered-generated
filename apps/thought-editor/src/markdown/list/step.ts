/** The entry `delta` places after `current`, wrapping at both ends. An unknown `current` starts from the top. */
export const step = <T>(entries: readonly T[], current: T, delta: 1 | -1): T | undefined => {
    const index = entries.indexOf(current)
    if (index === -1) return entries[0]
    return entries[(index + delta + entries.length) % entries.length]
}
