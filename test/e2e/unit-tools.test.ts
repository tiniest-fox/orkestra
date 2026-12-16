// The unit tools a step's turn is offered on its `orkestra-trak` server: `units_status`,
// which lists the project's units with where each stands in the checkout, and
// `check_units`, which says whether the checkout's own unit files would load — every
// problem at once — and changes nothing the engine runs.
//
// The turn is held open with `onPromptAfter`, as `process-tools.test.ts` holds it. The
// units run on the real adapter over real shells, as `units-flow.test.ts` runs them, with
// an engine said to listen, so only a warm unit starts by itself. Nothing here spends.

import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { toWeb } from "@effect/platform/HttpServerResponse"
import { McpToolResultDto } from "@orkestra/shared/dto/goals"
import { Deferred, Effect, Layer, Schedule, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Lib } from "../../src/library/ports/library.js"
import type { HostedProcess } from "../../src/library/types/process.js"
import { trakToolRoutes } from "../../src/app/trak-tools.js"
import { actionRoutes } from "../../src/app/routes/actions.js"
import { replayHistory } from "../../src/workflow/domain/replay.js"
import type { TrakId } from "../../src/workflow/domain/trak.js"
import { Store } from "../../src/workflow/ports/store.js"
import { TurnTools } from "../../src/workflow/ports/turn-tools.js"
import { composer, type FlowDeps, runFlowWithAgentLog } from "../support/flow.js"
import { gated, mount } from "../support/http.js"
import { library } from "../support/library.js"
import { create, idle } from "../support/scenario.js"
import { onPromptAfter, reply } from "../support/scripted-agent.js"
import { inheritedEnvironment } from "../support/scripted-environment.js"
import { executable, job, scratch, tool as sandboxTool, unitsOverShells } from "../support/units.js"

const { post } = mount(actionRoutes, trakToolRoutes)

const SCRIPTS = scratch("orkestra-unit-tools-")

/** Never started here: nothing calls its trigger. */
const web: HostedProcess = {
  name: "web",
  description: "the web server",
  page: true,
  readySeconds: 5,
  needs: ["gems"],
  triggers: ["serve-web"],
  warm: false,
  priority: false,
  path: executable(join(SCRIPTS, "processes", "web.sh"), "#!/bin/bash\nexec sleep 60\n"),
}

const HELD = /artifact named `1-work`/

const jsonOf = (response: Parameters<typeof toWeb>[0]) =>
  Effect.promise(async (): Promise<unknown> => {
    const parsed: unknown = JSON.parse(await toWeb(response).text())
    return parsed
  })

/** One call, as `orkestra trak-tools` forwards it, and what the agent reads back. */
const call = (id: TrakId, name: string, args: unknown = {}) =>
  Effect.gen(function* () {
    const response = yield* post(id, `tools/${name}`, { call: "toolu_1", arguments: args })
    expect(response.status).toBe(200)
    return Schema.decodeUnknownSync(McpToolResultDto)(yield* jsonOf(response))
  })

/** Approve the plan and wait for the held turn to open. */
const intoTurn = (id: TrakId) =>
  Effect.gen(function* () {
    yield* create(id, "Add a --json flag")
    expect((yield* post(id, "act", yield* gated(id, { action: "approve" }))).status).toBe(202)
    yield* (yield* TurnTools)
      .current(id)
      .pipe(Effect.repeat({ until: (t) => t !== undefined, schedule: Schedule.spaced("1 millis") }))
  }).pipe(Effect.timeout("20 seconds"), Effect.orDie)

type HeldBody = (id: TrakId, checkout: string) => Effect.Effect<void, never, FlowDeps>

/**
 * A flow whose `work` turn is held open while `body` runs, the project declaring a warm
 * job `gems`, the process `web` that needs it, and a lazy tool `rg`.
 */
const held = (body: HeldBody) =>
  Effect.runPromise(Deferred.make<void>()).then((release) =>
    runFlowWithAgentLog(
      [composer("work"), onPromptAfter(HELD, Deferred.await(release), reply.artifact("v1"))],
      (id) =>
        Effect.gen(function* () {
          yield* intoTurn(id)
          const checkout = replayHistory(id, yield* (yield* Store).events(id)).worktree?.path
          if (checkout === undefined) return yield* Effect.die("the turn has no checkout")
          yield* body(id, checkout)
          yield* Deferred.succeed(release, undefined)
          yield* idle(id)
        }).pipe(Effect.orDie),
      library({
        jobs: new Map([job(SCRIPTS, "gems", { warm: true, triggers: ["bundle"] })]),
        processes: new Map([["web", web]]),
        tools: new Map([sandboxTool(SCRIPTS, "rg")]),
      }),
      undefined,
      undefined,
      undefined,
      Layer.mergeAll(
        inheritedEnvironment,
        unitsOverShells({
          toolsRoot: join(scratch("tools-"), "tools"),
          engine: () => ({ url: "http://127.0.0.1:1", token: "tok" }),
        }),
      ),
    ),
  )

/** `units_status` once the warm job has ended. */
const settled = (id: TrakId) =>
  Effect.gen(function* () {
    for (;;) {
      const status = yield* call(id, "units_status")
      if (status.text.includes("`gems` (job) — ready")) return status
      yield* Effect.sleep("20 millis")
    }
  }).pipe(Effect.timeout("20 seconds"), Effect.orDie)

/** `text` as the checkout's `.orkestra/jobs/<name>.sh`. */
const jobFile = (checkout: string, name: string, header: string) => {
  mkdirSync(join(checkout, ".orkestra", "jobs"), { recursive: true })
  writeFileSync(
    join(checkout, ".orkestra", "jobs", `${name}.sh`),
    `#!/bin/bash\n# ---\n# description: the ${name} job\n${header}# ---\nexit 0\n`,
  )
}

/** A tool file, which `triggers:` may name once across the tools. */
const toolFile = (checkout: string, name: string, header: string) => {
  mkdirSync(join(checkout, ".orkestra", "tools"), { recursive: true })
  writeFileSync(
    join(checkout, ".orkestra", "tools", `${name}.sh`),
    `#!/bin/sh\n# ---\n# description: the ${name} tool\n# version: "1"\n${header}# ---\nexit 0\n`,
  )
}

const listed: HeldBody = (id) =>
  Effect.gen(function* () {
    const status = yield* settled(id)
    expect(status.isError).toBe(false)
    expect(status.text).toContain(
      "- `gems` (job) — ready; starts with the checkout; triggers: `bundle`",
    )
    expect(status.text).toContain(
      "- `web` (process) — not started; triggers: `serve-web`; needs: `gems`",
    )
    expect(status.text).toContain("- `rg` (tool) — not started; triggers: `rg`")
  })

const loads: HeldBody = (id, checkout) =>
  Effect.gen(function* () {
    const none = yield* call(id, "check_units")
    expect(none.isError).toBe(false)
    expect(none.text).toContain("This checkout declares no unit")

    jobFile(checkout, "gems", "# triggers: [bundle]\n")
    jobFile(checkout, "db", "# needs: [gems]\n")
    const fine = yield* call(id, "check_units")
    expect(fine.isError).toBe(false)
    expect(fine.text).toBe("All 2 unit file(s) in this checkout load.")
  })

/** Each problem, as the files that make it and a line the answer holds. */
const PROBLEMS = [
  {
    problem: "a bad header",
    files: [["gems", "# warm: often\n"]],
    says: "- `jobs/gems.sh` — frontmatter needs `description:`",
  },
  {
    problem: "a trigger that two tools list",
    files: [
      ["gems", "# triggers: [bundle]\n"],
      ["more-gems", "# triggers: [bundle]\n"],
    ],
    says: "- `tools/more-gems.sh` — `triggers:` names `bundle`, which the tool `gems` (tools/gems.sh) also triggers.",
  },
  {
    problem: "an unknown need",
    files: [["db", "# needs: [gemz]\n"]],
    says: "- `jobs/db.sh` — unknown `needs:` entr(ies): gemz",
  },
  {
    problem: "a needs: cycle",
    files: [
      ["a", "# needs: [b]\n"],
      ["b", "# needs: [a]\n"],
    ],
    says: "- `jobs/a.sh` — `needs:` goes round in a circle: a → b → a.",
  },
] as const

const reports =
  (p: (typeof PROBLEMS)[number]): HeldBody =>
  (id, checkout) =>
    Effect.gen(function* () {
      for (const [name, header] of p.files)
        (p.problem.includes("tools") ? toolFile : jobFile)(checkout, name, header)
      const answer = yield* call(id, "check_units")
      expect(answer.isError).toBe(false)
      expect(answer.text).toContain("The unit files in this checkout do not load.")
      expect(answer.text).toContain(p.says)
    })

/** What the engine runs for the trak, as far as a turn can see it. */
const engineView = (id: TrakId, checkout: string) =>
  Effect.gen(function* () {
    return {
      status: (yield* call(id, "units_status")).text,
      shims: readdirSync(join(checkout, ".orkestra", ".shims")).sort(),
      library: yield* Lib,
    }
  })

const everyProblemAndNothingChanged: HeldBody = (id, checkout) =>
  Effect.gen(function* () {
    yield* settled(id)
    const before = yield* engineView(id, checkout)
    jobFile(checkout, "gems", "# warm: often\n")
    toolFile(checkout, "bundler", "# triggers: [bundle]\n")
    toolFile(checkout, "more-gems", "# triggers: [bundle]\n")
    jobFile(checkout, "db", "# needs: [gemz]\n")
    jobFile(checkout, "a", "# needs: [b]\n")
    jobFile(checkout, "b", "# needs: [a]\n")
    const answer = yield* call(id, "check_units")
    const lines = answer.text.split("\n").filter((l) => l.startsWith("- "))
    expect(lines).toEqual([
      expect.stringContaining("- `jobs/gems.sh` — frontmatter needs `description:`"),
      expect.stringContaining(
        "- `tools/more-gems.sh` — `triggers:` names `bundle`, which the tool `bundler`",
      ),
      expect.stringContaining("- `jobs/db.sh` — unknown `needs:` entr(ies): gemz"),
      expect.stringContaining("- `jobs/a.sh` — `needs:` goes round in a circle: a → b → a."),
    ])
    const after = yield* engineView(id, checkout)
    expect(after.status).toBe(before.status)
    expect(after.shims).toEqual(before.shims)
    expect(after.library).toBe(before.library)
    rmSync(join(checkout, ".orkestra", "jobs"), { recursive: true })
    rmSync(join(checkout, ".orkestra", "tools"), { recursive: true })
  })

describe("a step's unit tools", () => {
  it("list every unit with its kind, its state in the checkout and its triggers", async () => {
    await expect(held(listed)).resolves.toBeUndefined()
  })

  it("say the checkout's unit files load, and that a checkout with none declares none", async () => {
    await expect(held(loads)).resolves.toBeUndefined()
  })

  it.each(PROBLEMS)("report $problem by its file and reason", async (p) => {
    await expect(held(reports(p))).resolves.toBeUndefined()
  })

  it("report every problem at once, and change nothing the engine runs", async () => {
    await expect(held(everyProblemAndNothingChanged)).resolves.toBeUndefined()
  })
})
