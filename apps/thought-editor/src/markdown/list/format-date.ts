/** The local calendar day, e.g. `2026-12-15`: one width for every row, so the column stays straight. */
export const formatDate = (at: number) => {
    const date = new Date(at)
    const pad = (value: number) => String(value).padStart(2, "0")
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
