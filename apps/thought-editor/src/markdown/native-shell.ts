type ShellWindow = Window & {
    webkit?: { messageHandlers?: { shell?: { postMessage: (message: string) => void } } }
}

/** Hides the Mac app, as a second Option-Space does. Undefined in a browser, which has no such thing. */
export const hideWindow = (() => {
    const shell = (window as ShellWindow).webkit?.messageHandlers?.shell
    return shell ? () => shell.postMessage("hide") : undefined
})()
