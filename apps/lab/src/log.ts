/**
 * One JSON line per meaningful operation, so local runs and Vercel logs read the same way.
 */
export const log = (event: string, fields: Record<string, unknown> = {}): void => {
    process.stdout.write(
        `${JSON.stringify({ ...fields, event, loggedAt: new Date().toISOString() })}\n`
    )
}

export const describeError = (error: unknown): string =>
    error instanceof Error ? error.message : String(error)
