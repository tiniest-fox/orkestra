// Where this build of Orkestra keeps what it ships: the prompt templates, the shipped
// agent file, the built client and its own version.
//
// Two layouts, one root. From the checkout, every entry point runs `src/` under `tsx`;
// from `pnpm build`, `dist/serve.js` runs with every asset copied beside it at the path
// it has in the checkout. A module cannot find an asset by its distance from itself — the
// bundle folds it into an entry file or into a chunk under `dist/chunks/`, whichever the
// bundler picks, and `import.meta.url` names that file — and `process.cwd()` is the
// repository being driven, which never holds these. So the root is found the way Node
// finds a package: walk up from this module to the nearest `package.json`. That is the
// checkout from `src/app/`, and `dist/` from any file of the bundle, where `build.ts`
// writes one for exactly this purpose.
//
// **Every asset here is at the same relative path in both layouts**, because `build.ts`
// copies each asset to where it sits in the checkout. It copies the list its own
// `ASSETS` names, though — so a path added here must be added there as well. Miss it
// and `pnpm build` still succeeds; the bundle is simply short an asset, which an
// eagerly-read one turns into a boot that fails and a lazily-read one into a request
// that does, once.

import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * The nearest directory at or above `from` holding a `package.json`. Throws rather
 * than guessing: a module with no package above it is a broken install, and every
 * read below would fail one turn later with a path that explains nothing.
 */
export const packageRoot = (from: string): string => {
  let dir = from
  for (;;) {
    if (existsSync(join(dir, "package.json"))) return dir
    const up = dirname(dir)
    if (up === dir) throw new Error(`no package.json at or above ${from}`)
    dir = up
  }
}

export const PACKAGE_ROOT = packageRoot(dirname(fileURLToPath(import.meta.url)))

/** The prompt templates, one `<name>.md` per `TemplateName`. */
export const TEMPLATES = join(PACKAGE_ROOT, "src", "prompts", "templates")

/**
 * What Orkestra ships of policy: `generic.md`, and `agents/` and `checks/` — the fleet and
 * the scripts every project starts from, written as a `.orkestra/` would write them.
 */
export const SHIPPED_AGENTS = join(PACKAGE_ROOT, "src", "library", "shipped")

/** Where `pnpm --filter @orkestra/client build` writes, and what the engine serves at `/`. */
export const CLIENT_DIST = join(PACKAGE_ROOT, "client", "dist")

/**
 * An entry point this build runs as a process of its own: `src/<name>.ts` in the checkout
 * and `<name>.js` in the bundle. Not an asset `build.ts` copies — it is one of its
 * `ENTRY_POINTS` — so these are the paths here that differ between the two layouts, and the
 * source file being present is what says which one this is.
 */
const entryPoint = (name: string): string => {
  const source = join(PACKAGE_ROOT, "src", `${name}.ts`)
  return existsSync(source) ? source : join(PACKAGE_ROOT, `${name}.js`)
}

/** `ork`, which a session's tool server runs as `orkestra trak-tools` or `orkestra goal-tools`. */
export const ORK_ENTRY = entryPoint("ork")

/** The process `MermaidDiagramsLayer` checks diagrams in. */
export const DIAGRAM_PARSER = entryPoint("diagram-parser")

/**
 * The version in the package's own `package.json` — what `/api/health` reports and
 * `ork --version` prints. `build.ts` writes the same number into `dist/package.json`.
 */
export const version = (): string => {
  const parsed: unknown = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8"))
  if (typeof parsed !== "object" || parsed === null || !("version" in parsed)) return "unknown"
  return typeof parsed.version === "string" ? parsed.version : "unknown"
}
