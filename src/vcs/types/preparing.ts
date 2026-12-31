// types: what the engine is doing to give a trak somewhere to work, for a surface that
// shows a person which preparation is under way rather than one word for all of them.

import { Data } from "effect"

/**
 * One preparation, by what it does. `Checkout` is a linked worktree made on this machine.
 * `Creating`, `Resuming` and `Rebuilding` are the trak's sandbox made from the runner's
 * tools template, started again after an idle stop, or made again with its uncommitted work
 * carried across. `Seeding` is the repository sent into a new sandbox, `Copying` the files
 * a command there reads sent, `sent` of `total`. `SettingUp` is the project's setup script
 * run before the work that needs it, and `SetupBeside` the same script still running
 * beside a turn that started ahead of it.
 */
export type PreparingPhase = Data.TaggedEnum<{
  Checkout: {}
  Creating: {}
  Resuming: {}
  Rebuilding: {}
  Seeding: {}
  Copying: { readonly sent: number; readonly total: number }
  SettingUp: {}
  SetupBeside: {}
}>
export const PreparingPhase = Data.taggedEnum<PreparingPhase>()

/**
 * A runner's verb whose stages a `StageTime` may name. `create`, `status` and `transfer`
 * are the ones the engine reports from their answers — see `Sandboxes.create`. `exec` is a
 * command run in a sandbox, whose stages only the caller that ran it can time and report.
 */
export type TimedVerb = "create" | "status" | "transfer" | "exec"

/**
 * One stage of a trak's preparation that ended, and how long it took in milliseconds.
 * `verb` names the runner's verb for a stage the runner timed and named itself; a stage
 * the engine timed has none, and is named by its `PreparingPhase` tag, or as `HOST_GIT` or
 * `HELD`.
 */
export interface StageTime {
  readonly stage: string
  readonly verb?: TimedVerb
  readonly ms: number
  readonly failed?: boolean
}

/** The engine's name for its own git work on this machine before a sandbox is asked about. */
export const HOST_GIT = "HostGit"

/**
 * The engine's name for the time a trak's first checkout or agent turn waited for the boot's
 * update to end — see `BootHold`. On the log before the work it kept waiting, so the turn's
 * own time is counted from the end of the wait.
 */
export const HELD = "Held"

/**
 * The engine's names for the stages of a seed: the exec that clones the trak branch, the
 * push of commits `origin` lacks and the exec that checks the branch out after it, and the
 * unshallow that follows a clone in the background.
 */
export const SeedStage = {
  clone: "Clone",
  push: "Push",
  checkout: "CheckOutBranch",
  unshallow: "Unshallow",
} as const

/**
 * The engine's names for its work on a trak's turn that no phase names, which `StageMemory`
 * lists and no log holds. `whole` runs from the start of the turn's command until the agent
 * CLI has started, over every other stage of that turn. `ready` writes the paperwork and
 * settles the environment and the credential, `request` builds the prompt and what goes with
 * it, and the last three are a resumed session's, in a sandbox.
 */
export const TurnStage = {
  whole: "PreparingTurn",
  ready: "MakingReady",
  request: "BuildingRequest",
  wake: "WakingSandbox",
  restore: "TakingSessionFromStore",
  copyIn: "CopyingSessionIn",
} as const
