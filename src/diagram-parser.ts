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

import type { Mermaid } from "mermaid"

const load = async (): Promise<Mermaid> => {
  const { Window } = await import("happy-dom")
  Reflect.set(globalThis, "window", new Window())
  try {
    const { default: mermaid } = await import("mermaid")
    return mermaid
  } finally {
    Reflect.deleteProperty(globalThis, "window")
  }
}

const loading = load()

/** Every rejection from `parse` is its account of the source, so each is a refusal. */
const refusalOf = async (mermaid: Mermaid, source: string): Promise<string | undefined> => {
  try {
    await mermaid.parse(source)
    return undefined
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

const answer = async (id: unknown, source: unknown): Promise<void> => {
  // Outside the catch: a failed import is not a verdict on the diagram, so it is left to
  // end this process, which the engine reports as the parser's failure.
  const mermaid = await loading
  process.send?.({ id, reason: await refusalOf(mermaid, String(source)) })
}

process.on("message", (asked: unknown) => {
  if (typeof asked !== "object" || asked === null) return
  void answer(Reflect.get(asked, "id"), Reflect.get(asked, "source"))
})

// The engine is gone, however it went — a `SIGKILL` runs none of its finalizers.
process.on("disconnect", () => {
  process.exit()
})
