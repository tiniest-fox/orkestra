// The process `agent/adapters/diagrams-mermaid.ts` starts to check a diagram, and ends to
// free what the parser holds: `{ id, source }` in over IPC, `{ id, reason? }` back, where
// `reason` is why the source does not parse.
//
// **Runs on plain `node`, with no loader**: from the checkout Node strips the types itself.
// So it imports packages and nothing of the engine's — a relative import spelled `.js` for
// a `.ts` file does not resolve here.
//
// **Both imports are dynamic so that no entry file of the build holds the parser**, this
// one included, and so that mermaid is not evaluated before the `window` it needs. Most
// diagram types reach DOMPurify at module load and throw `DOMPurify.addHook is not a
// function` with no window; `parse` itself needs none.
//
// **Only `parse` is ever called.** `initialize` and `render` write mermaid's module-level
// config, which `parse` reads.

import { registerHooks } from "node:module"
import type { Mermaid } from "mermaid"

/** What `parse` has imported and `codeLoaded` has not yet vouched for, each importer before its imports. */
const imported = new Set<string>()
/** Imports that found no file, or none that could be read. */
const lost: unknown[] = []

/** Only `import`s are noted: what one `require`s fails inside it, and so fails it. */
const watchImports = (): void => {
  registerHooks({
    resolve: (specifier, context, next) => {
      try {
        return next(specifier, context)
      } catch (error) {
        if (context.conditions.includes("import")) lost.push(error)
        throw error
      }
    },
    load: (url, context, next) => {
      if (!context.conditions.includes("import")) return next(url, context)
      try {
        const loaded = next(url, context)
        imported.add(url)
        return loaded
      } catch (error) {
        lost.push(error)
        throw error
      }
    },
  })
}

/**
 * Throws where code `parse` imported did not load. Mermaid imports each diagram type, and
 * the libraries of some, inside `parse`, and a failure there rejects as a syntax error does,
 * so the rejection cannot say which it was. Importing the same modules again can: one that
 * did not compile or threw fails again, and one that ran is answered from memory. A module
 * with nothing exported is a file cut short between two statements.
 */
const codeLoaded = async (): Promise<void> => {
  if (lost.length > 0) throw lost[0]
  for (const url of imported) {
    // oxlint-disable-next-line no-await-in-loop -- in the order they were imported, or a module could run before one that has to run first
    const module: unknown = await import(url)
    if (typeof module !== "object" || module === null || Object.keys(module).length === 0) {
      throw new Error(`${url} exports nothing`)
    }
    imported.delete(url)
  }
}

const load = async (): Promise<Mermaid> => {
  const { Window } = await import("happy-dom")
  Reflect.set(globalThis, "window", new Window())
  try {
    const { default: mermaid } = await import("mermaid")
    watchImports()
    return mermaid
  } finally {
    Reflect.deleteProperty(globalThis, "window")
  }
}

const loading = load()

/**
 * Why `source` does not parse. A rejection from `parse` is mermaid's account of the source
 * only where the code it needed loaded, which `codeLoaded` settles before this is sent.
 */
const refusalOf = async (mermaid: Mermaid, source: string): Promise<string | undefined> => {
  try {
    await mermaid.parse(source)
    return undefined
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

const answer = async (id: unknown, source: unknown): Promise<void> => {
  // Neither await is caught: a failed import is not a verdict on the diagram, so it is left
  // to end this process, which the engine reports as the parser's failure.
  const mermaid = await loading
  const reason = await refusalOf(mermaid, String(source))
  await codeLoaded()
  process.send?.({ id, reason })
}

process.on("message", (asked: unknown) => {
  if (typeof asked !== "object" || asked === null) return
  void answer(Reflect.get(asked, "id"), Reflect.get(asked, "source"))
})

// The engine is gone, however it went — a `SIGKILL` runs none of its finalizers.
process.on("disconnect", () => {
  process.exit()
})
