// The SQLite adapter, the store an engine with no external one keeps, against a real file in
// a throwaway `.orkestra` directory.

import { mkdirSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { MemoryRunsLayer } from "../../src/workflow/adapters/runs-memory.js"
import { SqliteStoresLayer, sqliteStorePath } from "../../src/workflow/adapters/store-sqlite.js"
import { Events } from "../../src/workflow/domain/event.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import { summaryOf } from "../../src/workflow/domain/summary.js"
import { TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { storeContract, storeCorruptionContract, storeUnfencedContract } from "./store.js"

// `orkestraDir` walks up looking for `.orkestra`, so the scratch directory has to hold one.
const layer = (scratchDir: string) => {
  mkdirSync(join(scratchDir, ".orkestra"), { recursive: true })
  return SqliteStoresLayer(scratchDir)
}

const sqlite = { label: "sqlite", layer, runs: () => MemoryRunsLayer }

/** `body` against the scratch project's file, on a connection of its own. */
const onFile = (scratchDir: string, body: (db: DatabaseSync) => void): void => {
  const db = new DatabaseSync(sqliteStorePath(join(scratchDir, ".orkestra")))
  body(db)
  db.close()
}

storeContract(sqlite)
storeUnfencedContract(sqlite)
storeCorruptionContract({
  ...sqlite,
  corrupt: (scratchDir, id) => {
    onFile(scratchDir, (db) => {
      db.prepare("insert into log (of, key, line) values ('trak', ?, 'not valid json{')").run(id)
    })
  },
  unreadable: (scratchDir) => {
    onFile(scratchDir, (db) => db.exec("drop table log"))
  },
  corruptSummary: (scratchDir, id) => {
    onFile(scratchDir, (db) => {
      db.prepare("update summaries set summary = ? where key = ?").run('{"format":1,"ev', id)
    })
  },
})

/** What `remove` ran in a release that kept no summaries. */
const removeAsOlderRelease = (db: DatabaseSync, id: TrakId): void => {
  db.prepare("delete from log where of = 'trak' and key = ?").run(id)
  db.prepare("delete from transcript where of = 'trak' and key = ?").run(id)
  db.prepare("delete from views where key = ?").run(id)
  db.prepare("update versions set log = log + 1, transcript = transcript + 1 where key = ?").run(id)
}

describe("a trak removed by a release that kept no summaries", () => {
  it("takes its summary with it, so a trak made again as long does not match it", async () => {
    const scratchDir = mkdtempSync(join(tmpdir(), "orkestra-store-"))
    const id = TrakId.make("same")
    const loaded = await Effect.runPromise(
      Effect.gen(function* () {
        const store = yield* Store
        const log = [Events.trakCreated("a"), Events.abandoned("no")]
        yield* store.append(id, log, { after: 0 })
        const version = (yield* store.versions(id)).log
        const summary = summaryOf(replayHistory(id, log), log.length)
        if (summary === undefined) return yield* Effect.die("the trak is not archived")
        yield* store.saveSummary(id, summary, version)
        const saved = yield* store.summaries()
        onFile(scratchDir, (db) => removeAsOlderRelease(db, id))
        yield* store.append(id, log, { after: 0 })
        return { saved: saved.length, after: yield* store.summaries() }
      }).pipe(Effect.provide(layer(scratchDir))),
    )
    expect(loaded).toEqual({ saved: 1, after: [] })
  })
})

describe("a SQLite file written before summaries were kept", () => {
  it("gains the table when it is opened, with its logs as they were", async () => {
    const scratchDir = mkdtempSync(join(tmpdir(), "orkestra-store-"))
    const id = TrakId.make("old")
    const log = [Events.trakCreated("a"), Events.abandoned("no")]
    const opened = <A, E>(body: Effect.Effect<A, E, Store>) =>
      Effect.runPromise(Effect.provide(body, layer(scratchDir)))

    await opened(Effect.flatMap(Store, (store) => store.append(id, log, { after: 0 })))
    onFile(scratchDir, (db) => db.exec("drop trigger summary_goes_with_log; drop table summaries"))

    const loaded = await opened(
      Effect.gen(function* () {
        const store = yield* Store
        const before = yield* store.summaries()
        const version = (yield* store.versions(id)).log
        const events = yield* store.events(id)
        const summary = summaryOf(replayHistory(id, events), events.length)
        if (summary === undefined) return yield* Effect.die("the trak is not archived")
        yield* store.saveSummary(id, summary, version)
        return { before, saved: yield* store.summaries() }
      }),
    )
    expect(loaded.before).toEqual([])
    expect(loaded.saved).toMatchObject([{ id, summary: { events: 2 }, logged: 2 }])
  })
})
