/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"
import { VitePWA } from "vite-plugin-pwa"

/** Every page besides the classic editor at `/`, by its path. Each has an HTML file of that name. */
const PAGES = ["grid", "markdown"]

/**
 * `/grid` serves grid.html in dev and preview, as `cleanUrls` in vercel.json does on Vercel, and
 * as the service worker's precache does offline (Workbox tries `/grid.html` for `/grid`).
 */
const pageRoutes = (): Plugin => {
    const rewrite = (url: string | undefined) => {
        const page = PAGES.find(name => url === `/${name}` || url?.startsWith(`/${name}?`))
        return page ? url?.replace(`/${page}`, `/${page}.html`) : url
    }
    return {
        name: "page-routes",
        configureServer: server => {
            server.middlewares.use((req, _res, next) => {
                req.url = rewrite(req.url)
                next()
            })
        },
        configurePreviewServer: server => {
            server.middlewares.use((req, _res, next) => {
                req.url = rewrite(req.url)
                next()
            })
        }
    }
}

/**
 * @remarks
 * The service worker precaches the whole build, so after the first visit the app opens from disk
 * with no network round trip. `autoUpdate` swaps in a new deploy on the next launch.
 */
export default defineConfig({
    plugins: [
        pageRoutes(),
        react(),
        tailwindcss(),
        VitePWA({
            registerType: "autoUpdate",
            //  Vercel deployment protection gates the site; without credentials the browser
            //  fetches the manifest anonymously, gets the login wall, and offers no install.
            useCredentials: true,
            includeAssets: ["icon.svg"],
            manifest: {
                name: "ALTERED",
                short_name: "ALTERED",
                description: "A generated prototype of a keyboard-first thought editor.",
                display: "standalone",
                start_url: "/",
                background_color: "#101010",
                theme_color: "#101010",
                icons: [
                    { src: "icon-192.png", sizes: "192x192", type: "image/png" },
                    { src: "icon-512.png", sizes: "512x512", type: "image/png" },
                    {
                        src: "icon-512.png",
                        sizes: "512x512",
                        type: "image/png",
                        purpose: "maskable"
                    }
                ]
            },
            workbox: { globPatterns: ["**/*.{js,css,html,svg,png,woff2}"] }
        })
    ],
    //  One deploy and one service worker for every page: the classic editor at / and PAGES.
    build: {
        rolldownOptions: {
            input: {
                main: "index.html",
                ...Object.fromEntries(PAGES.map(page => [page, `${page}.html`]))
            }
        }
    },
    //  Maps styles inspected in devtools back to their source file and line.
    css: { devSourcemap: true },
    test: { include: ["src/**/*.test.ts"] }
})
