import "@fontsource-variable/geist-mono"
import "./markdown.css"
import { registerSW } from "virtual:pwa-register"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { StoreProvider } from "../data/store.tsx"
import { seedOnce } from "../data/writes.ts"
import { log } from "../observability/log.ts"
import { ThoughtsList } from "./list/thoughts-list.tsx"

const root = document.getElementById("root")
if (!root) throw new Error("markdown.html is missing #root.")

registerSW({
    immediate: true,
    onRegisterError: cause => log("error", "service worker registration failed", { cause })
})

/** As in the other editors: a failed seed is already logged, and the list opens on what is stored. */
seedOnce()
    .catch(() => undefined)
    .finally(() => {
        createRoot(root).render(
            <StrictMode>
                <StoreProvider>
                    <ThoughtsList />
                </StoreProvider>
            </StrictMode>
        )
    })
