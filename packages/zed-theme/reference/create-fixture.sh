#!/usr/bin/env bash
#
# Creates a throwaway project that puts every state a theme has to draw on screen at once: each git
# status, a merge conflict, diagnostics, a markdown page, and one sample per language.
#
#   create-fixture.sh <folder>
#
# The folder must not exist yet. Open it with `zed -n <folder>`. See README.md beside this script.
set -euo pipefail

root="${1:?Usage: create-fixture.sh <folder>}"
[[ -e "$root" ]] && { echo "$root already exists" >&2; exit 1; }

mkdir -p "$root"/{.zed,dist,docs,samples,src/{components,cursor,lib}}
cd "$root"

export GIT_AUTHOR_DATE="2026-12-16T08:00:00Z" GIT_COMMITTER_DATE="2026-12-16T08:00:00Z"
git init -q -b main
git config user.name Fixture
git config user.email fixture@example.test
git config commit.gpgsign false

cat > .gitignore <<'E'
dist/
*.log
E
echo built > dist/out.js
echo log > debug.log

cat > tsconfig.json <<'E'
{
    "compilerOptions": {
        "strict": true,
        "jsx": "preserve",
        "target": "ES2023",
        "module": "Preserve",
        "allowImportingTsExtensions": true,
        "noEmit": true
    },
    "include": ["src"]
}
E

cat > src/cursor/decoder.ts <<'E'
import { formatDate, MAX_THOUGHTS, type Sort, type ThoughtId } from "../lib/thoughts.ts"

/**
 * Where one page of thoughts ends and the next begins.
 * @remarks A cursor is only valid for the sorts it was made with.
 */
type PageCursor = {
    sorts: readonly Sort[]
    after: ThoughtId | null
    limit?: number
}

const cursorPattern = /^[A-Za-z0-9_-]{8,}$/u
const fallbackMessage = "This page has moved.\n"

class CursorError extends Error {
    static readonly code = "CURSOR_INVALID"

    constructor(readonly cursor: string) {
        super(`Bad cursor: ${cursor.slice(0, 12)}`)
    }
}

// Sorts are compared by field, so a renamed field restarts at page one.
function matchesSorts(cursor: PageCursor, sorts: readonly Sort[]): boolean {
    return cursor.sorts.length === sorts.length && cursor.sorts.every((sort, index) => sort === sorts[index])
}

async function decodePageCursor(text: string, sorts: readonly Sort[]): Promise<PageCursor | null> {
    if (!cursorPattern.test(text)) throw new CursorError(text)

    const decoded = JSON.parse(atob(text)) as PageCursor
    const limit = Math.min(decoded.limit ?? 10, MAX_THOUGHTS)

    if (!matchesSorts(decoded, sorts)) {
        console.warn(fallbackMessage, formatDate(new Date()))
        return null
    }

    return { ...decoded, limit }
}

export { CursorError, decodePageCursor, type PageCursor }
E

cat > src/lib/thoughts.ts <<'E'
export const MAX_THOUGHTS = 10

export type ThoughtId = `thought-${string}`

export enum Sort {
    Added = "added",
    Updated = "updated"
}

export function formatDate(date: Date): string {
    return date.toISOString().slice(0, 10)
}

export function sortThoughts(ids: string[], sort: Sort): string[] {
    const direction = sort === Sort.Added ? 1 : -1

    return [...ids].sort((a, b) => a.localeCompare(b) * direction)
}

export function countWords(text: string): number {
    return text.split(/\s+/).filter(Boolean).length
}
E

cat > src/jsx.d.ts <<'E'
declare namespace JSX {
    interface IntrinsicElements {
        [name: string]: Record<string, unknown>
    }
}
E

cat > src/components/thought-list.tsx <<'E'
import { MAX_THOUGHTS, type ThoughtId } from "../lib/thoughts.ts"

type ThoughtListProps<Item extends { id: ThoughtId }> = {
    items: readonly Item[]
    focusedId?: ThoughtId
    renderItem: (item: Item, index: number) => JSX.IntrinsicElements
}

const emptyMessage = "Nothing here yet."

export function ThoughtList<Item extends { id: ThoughtId }>({
    items,
    focusedId,
    renderItem
}: ThoughtListProps<Item>) {
    // Anything past the limit is on the next page.
    const visible = items.slice(0, MAX_THOUGHTS)

    if (visible.length === 0) return <p className="text-foreground/32-64">{emptyMessage}</p>

    return (
        <ol data-count={visible.length} aria-label="Thoughts">
            {visible.map((item, index) => (
                <li key={item.id} aria-current={item.id === focusedId ? "true" : undefined}>
                    {renderItem(item, index)}
                </li>
            ))}
        </ol>
    )
}
E

cat > src/lib/broken.ts <<'E'
export function firstWord(text: string): number {
    const unused = 1
    return text.split(" ")[0]
}
E
cat > src/lib/old-name.ts <<'E'
export const double = (value: number) => value * 2
export const increment = (value: number) => value + 1
export const sentence = "long enough for git to see this as the same file"
E
echo 'export const removed = 1' > src/lib/removed.ts
echo 'export const removedStaged = 1' > src/lib/removed-staged.ts
echo 'export const theme = "dark"' > src/lib/conflicted.ts

cat > docs/demo.md <<'E'
---
title: Markdown Demo
quoted: "a: string with a colon"
---

# ALTERED

ALTERED is the data control platform for humans in the AI era, with an agent called **Koa** (short for
_Knowledge Orchestration Agent_).

## Emphasis

Plain, _italic_, **bold**, **_both_**, ~~struck~~, and `inline code` with **bold `code` and a [link](/koa) inside**.

> A quote with a [reference][koa] and <https://altered.computer>.

- A list item
- Another, with `const thoughts = await koa.search()`

1. First
2. Second

```ts
const thoughts = await koa.memory.search({ query: "what did I decide?", limit: 10 })
```

| Name | Value |
| ---- | ----: |
| one  |     1 |

---

[koa]: /koa "Koa"
E

cat > samples/app.py <<'E'
"""Module docstring."""

from dataclasses import dataclass, field

LIMIT: int = 10


@dataclass(frozen=True)
class Thought:
    """One thought."""

    id: str
    tags: list[str] = field(default_factory=list)

    def words(self, *, strip: bool = True) -> list[str]:
        # Each word once.
        return [word.strip() if strip else word for word in self.id.split(" ")]


def main() -> None:
    thought = Thought(id=f"hello {LIMIT:>4}", tags=["a", "b"])
    print(len(thought.words()), None, True, 3.14)


if __name__ == "__main__":
    main()
E

cat > samples/main.rs <<'E'
use std::collections::HashMap;

/// A store of thoughts.
#[derive(Debug, Clone)]
pub struct Store<'a> {
    items: HashMap<&'a str, u32>,
}

pub enum Event {
    Added(String),
    Removed { id: u64 },
}

impl<'a> Store<'a> {
    pub const LIMIT: usize = 10;

    pub fn insert(&mut self, key: &'a str) -> Option<u32> {
        if self.items.len() >= Self::LIMIT {
            return None;
        }
        self.items.insert(key, 1)
    }
}
E

cat > samples/page.html <<'E'
<!doctype html>
<html lang="en">
    <head>
        <!-- One surface -->
        <title>ALTERED</title>
        <link rel="stylesheet" href="/style.css" />
    </head>
    <body data-theme="dark">
        <h1 class="title">Thoughts &amp; notes</h1>
    </body>
</html>
E

cat > samples/style.css <<'E'
@import "./reset.css";

:root {
    --ratio: 6.25%;
    color-scheme: light dark;
}

/* Lines divide it, not shades. */
.list > li:nth-child(2n + 1)::before,
#focused {
    border: 1px solid hsl(0 0% var(--ratio));
    transform: translateY(calc(-1 * 2px));
    content: "\2014";
}

@media (width >= 640px) {
    a:hover {
        color: #808080;
    }
}
E

cat > samples/config.yaml <<'E'
# Deploy settings
name: altered
limits: &defaults
  pages: 10
  enabled: true
production:
  <<: *defaults
  region: "us-east-1"
  tags: [a, b]
E

cat > samples/deploy.sh <<'E'
#!/usr/bin/env bash
set -euo pipefail

# Build, then ship.
readonly TARGET="${1:-preview}"
for app in apps/*; do
    if [[ -f "$app/package.json" ]]; then
        echo "Building ${app##*/} for $TARGET" | tee -a build.log
    fi
done
E

cat > samples/data.json <<'E'
{
    "name": "altered",
    "version": 2,
    "nested": { "enabled": true, "ratio": 0.25, "missing": null },
    "list": ["a", "b\n"]
}
E

cat > samples/change.diff <<'E'
diff --git a/a.ts b/a.ts
index 1111111..2222222 100644
--- a/a.ts
+++ b/a.ts
@@ -1,3 +1,3 @@
 const same = 1
-const before = 2
+const after = 2
E

#  The terminal panel prints every ANSI color, then git's own colored output.
cat > terminal-colors.sh <<'E'
#!/usr/bin/env bash
names=(black red green yellow blue magenta cyan white)
for row in "normal 30 22" "bright 90 22" "dim 30 2" "bold 30 1"; do
    read -r label base weight <<< "$row"
    printf '%-8s' "$label"
    for i in "${!names[@]}"; do printf '\e[%s;%sm%-9s\e[0m' "$weight" "$((base + i))" "${names[$i]}"; done
    echo
done
printf '%-8s' on
for i in "${!names[@]}"; do printf '\e[30;%sm %-7s \e[0m' "$((40 + i))" "${names[$i]}"; done
printf '\ndefault \e[1mbold\e[0m \e[2mdim\e[0m \e[3mitalic\e[0m \e[4munderline\e[0m \e[7minverse\e[0m\n\n'
git -c color.ui=always status --short
git -c color.ui=always --no-pager diff samples/app.py
E
chmod +x terminal-colors.sh
cat > .zed/settings.json <<E
{
    "terminal": {
        "shell": {
            "with_arguments": { "program": "/bin/bash", "args": ["-c", "$PWD/terminal-colors.sh; exec sleep 100000"] }
        }
    }
}
E
printf '.zed/\nterminal-colors.sh\n' >> .git/info/exclude

git add -A
git commit -qm "Base"
git checkout -qb other
echo 'export const theme = "light"' > src/lib/conflicted.ts
git commit -qam "Use light"
git checkout -q main
echo 'export const theme = "system"' > src/lib/conflicted.ts
git commit -qam "Use system"
git merge other > /dev/null 2>&1 || true

#  Staged: changed, added, renamed, removed.
sed -i.bak 's/LIMIT: int = 10/LIMIT: int = 20/' samples/app.py && rm samples/app.py.bak
git mv src/lib/old-name.ts src/lib/new-name.ts
git rm -q src/lib/removed-staged.ts
echo 'export const added = true' > src/lib/added-staged.ts
git add samples/app.py src/lib/added-staged.ts

#  Unstaged: changed, removed, untracked.
sed -i.bak 's/3\.14)/3.1415)/' samples/app.py && rm samples/app.py.bak
rm src/lib/removed.ts
echo 'export const untracked = true' > src/lib/untracked.ts
cat > src/lib/thoughts.ts <<'E'
export const MAX_THOUGHTS = 12

export type ThoughtId = `thought-${string}`

export enum Sort {
    Added = "added",
    Updated = "updated"
}

export function formatDate(date: Date): string {
    return date.toISOString().slice(0, 10)
}

export function sortThoughts(ids: string[], sort: Sort): string[] {
    return [...ids].sort((a, b) => a.localeCompare(b) * (sort === Sort.Added ? 1 : -1))
}

export function countWords(text: string): number {
    return text.split(/\s+/).filter(Boolean).length
}

export function isEmpty(text: string): boolean {
    return countWords(text) === 0
}
E

echo "Created $root"
git status --short
