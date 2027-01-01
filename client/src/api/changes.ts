/** The `changes` slice's route: what a trak's branch, a step or the checkout changed. */

import { Schema } from "effect"
import { ChangesDto as ChangesSchema } from "@orkestra/shared/dto/changes"
import { get, trakPath } from "./http"
import type { ChangesDto } from "./types"

const decodeChanges = Schema.decodeUnknownSync(ChangesSchema)

/**
 * `GET /api/traks/:id/changes?at=&view=`. Free — a replay to resolve `at`, then `git diff`.
 *
 * `at` is `all` for everything the branch has done since it forked, `uncommitted` for what
 * is in the checkout and not yet committed, or a step index for what that one step landed.
 * The engine echoes it back on the answer, so a caller holding several slices can tell
 * which one came home.
 *
 * `view` is how much of it: `summary` is every file's counts and the lines of the files a
 * reader sees first, the rest marked `omitted: "deferred"`; `counts` is every file's counts
 * and no lines. Both carry every file of the slice, so a count read off either is the same.
 *
 * **`uncommitted` is the one slice that needs the checkout still to exist**; the rest are
 * computed from refs, so a merged or closed trak still answers.
 */
export const trakChanges = async (
  id: string,
  at: string,
  view: "summary" | "counts",
): Promise<ChangesDto> =>
  decodeChanges(await get(`${trakPath(id)}/changes?at=${encodeURIComponent(at)}&view=${view}`))

interface CountLine {
  /** Settles once the read now running has ended, however it ended. */
  ended: Promise<void>
  /** The read not yet begun, which every ask made meanwhile shares. */
  next: Promise<ChangesDto> | undefined
}

/** The counts being read, by trak; a trak with none running or waiting has no entry. */
const counting = new Map<string, CountLine>()

/**
 * Every uncommitted file of a trak's checkout and no lines — what a count is read off.
 *
 * **One read of a trak at a time, and one waiting behind it.** Each is a whole `git diff`,
 * and a trak moves faster than a slow one answers. An ask made during a read never takes that
 * read's answer, which may have passed a file before it changed: it shares the next read with
 * every other ask made meanwhile. Asks made in one task share the first.
 *
 * A read that fails fails the asks waiting on it and no later one.
 */
export const trakUncommittedCounts = (id: string): Promise<ChangesDto> => {
  const line: CountLine = counting.get(id) ?? {
    ended: new Promise((resolve) => {
      setTimeout(resolve, 0)
    }),
    next: undefined,
  }
  counting.set(id, line)
  line.next ??= line.ended.then(() => {
    const answer = trakChanges(id, "uncommitted", "counts")
    const settle = (): void => {
      if (line.next === undefined) counting.delete(id)
    }
    line.next = undefined
    line.ended = answer.then(settle, settle)
    return answer
  })
  return line.next
}

/**
 * `GET /api/traks/:id/changes?at=&path=&path=` — the named files of a slice, with their
 * hunks. How a file the slice sent without lines, `generated` or `deferred`, is filled in. A
 * path the slice does not touch answers no file.
 */
const trakChangedFiles = async (
  id: string,
  at: string,
  paths: readonly string[],
): Promise<ChangesDto> =>
  decodeChanges(
    await get(
      `${trakPath(id)}/changes?at=${encodeURIComponent(at)}${paths
        .map((path) => `&path=${encodeURIComponent(path)}`)
        .join("")}`,
    ),
  )

/**
 * How many paths one request names. A URL past about 8 KB is refused by some proxies, and
 * forty paths of a deep tree stay well under it.
 */
const PATHS_AT_ONCE = 40

interface Ask {
  readonly path: string
  readonly resolve: (answer: ChangesDto) => void
  readonly reject: (cause: unknown) => void
}

/** The files asked for in this task, by slice, not yet sent. */
const waiting = new Map<string, { readonly id: string; readonly at: string; asks: Ask[] }>()

const send = async (id: string, at: string, asks: readonly Ask[]): Promise<void> => {
  const paths = [...new Set(asks.map((ask) => ask.path))]
  const chunks = Array.from({ length: Math.ceil(paths.length / PATHS_AT_ONCE) }, (_, i) =>
    paths.slice(i * PATHS_AT_ONCE, (i + 1) * PATHS_AT_ONCE),
  )
  await Promise.all(
    chunks.map(async (chunk) => {
      const mine = asks.filter((ask) => chunk.includes(ask.path))
      try {
        const answer = await trakChangedFiles(id, at, chunk)
        for (const ask of mine)
          ask.resolve({ at: answer.at, files: answer.files.filter((f) => f.path === ask.path) })
      } catch (cause) {
        for (const ask of mine) ask.reject(cause)
      }
    }),
  )
}

/**
 * One file of a slice, with its hunks, answered as a slice holding that file alone.
 *
 * **Asked together with the other files asked for in the same task.** Cards that come into
 * view together each ask for their own file, and one request for all of them is one round
 * trip rather than one per card — which on a hosted engine is most of the wait.
 */
export const trakChangedFile = (id: string, at: string, path: string): Promise<ChangesDto> =>
  new Promise((resolve, reject) => {
    const key = `${id}\u0000${at}`
    const held = waiting.get(key)
    if (held !== undefined) {
      held.asks.push({ path, resolve, reject })
      return
    }
    waiting.set(key, { id, at, asks: [{ path, resolve, reject }] })
    setTimeout(() => {
      const batch = waiting.get(key)
      waiting.delete(key)
      if (batch !== undefined) void send(batch.id, batch.at, batch.asks)
    }, 0)
  })
