/**
 * Which doors to a new trak are open, read from the `useStartBlock` slot: New Trak's and New
 * Chat's, and on each page which choices run on a CLI the host says would not run for this
 * viewer.
 *
 * **In `hooks/` because five screens ask** — the app bar's doors, the list's dock, its empty
 * states and its git bar, and both pages — and they must agree: a door drawn on whose page
 * offers nothing is a press that sends the person straight back.
 *
 * **Public decides which CLI a choice runs on, and the host is told only the CLI.** Compose a
 * plan runs on `models.default`, an agent tile on its file's `model:`, and a chat tile on its
 * model; `cliOf` reads the CLI off the name. The slot is asked once per CLI, whatever the
 * page offers, so the hook calls are the same on every render.
 *
 * **A door is off only once every list its page offers has answered, and every choice on it
 * is blocked.** While a list is out or has failed the door stays on, as it does with no host:
 * a guess from half a list would turn a door off that a Codex agent still opens.
 */

import { useEffect, useRef } from "react"
import { useNavigate } from "@tanstack/react-router"
import type { AgentDto, ModelsDto } from "../api/types"
import { cliOf } from "../format/modelName"
import { type StartBlock, useStartBlock } from "../slots"
import { useAgents } from "./useAgents"
import { useModels } from "./useModels"

/** One door — New Trak's or New Chat's. */
export interface StartDoor {
  /** Every list the page offers has answered, so `off` is a verdict rather than a wait. */
  readonly known: boolean
  /** The host's answer, where every choice the page offers is blocked: the door is off. */
  readonly off: StartBlock | undefined
}

export interface StartDoors {
  readonly trak: StartDoor
  readonly chat: StartDoor
  /** The host's answer for the CLI this model runs on — `undefined` where a start may go ahead. */
  readonly blockOf: (model: string) => StartBlock | undefined
  /** `models.default`, which Compose a plan runs on and New Chat chooses first. */
  readonly fallback: string | undefined
}

/** The host's answer on each door that is off — what the list's doors draw from. */
export interface DoorsOff {
  readonly chat: StartBlock | undefined
  readonly trak: StartBlock | undefined
}

/** The slot's two answers, one per CLI. */
interface Answers {
  readonly claude: StartBlock | undefined
  readonly codex: StartBlock | undefined
}

/** A door over the models its page offers — off with the first one's answer when all are blocked. */
const doorOver = (
  choices: readonly string[] | undefined,
  blockOf: (model: string) => StartBlock | undefined,
): StartDoor => {
  if (choices === undefined) return { known: false, off: undefined }
  const blocks = choices.map(blockOf)
  const first = blocks[0]
  return { known: true, off: blocks.every((b) => b !== undefined) ? first : undefined }
}

/** The doors, from the two lists as they stand and the slot's answers. Pure. */
export const startDoors = (
  agents: readonly AgentDto[] | undefined,
  models: ModelsDto | undefined,
  answers: Answers,
): StartDoors => {
  const blockOf = (model: string): StartBlock | undefined => {
    const cli = cliOf(model)
    return cli === undefined ? undefined : answers[cli]
  }
  const trak =
    agents === undefined || models === undefined
      ? undefined
      : [models.default, ...agents.filter((a) => a.start).map((a) => a.model)]
  const chat = models === undefined ? undefined : [models.default, ...models.allowed]
  return {
    trak: doorOver(trak, blockOf),
    chat: doorOver(chat, blockOf),
    blockOf,
    fallback: models?.default,
  }
}

export const useStartDoors = (): StartDoors => {
  const agents = useAgents().data
  const models = useModels().data
  const claude = useStartBlock("claude")
  const codex = useStartBlock("codex")
  return startDoors(agents, models, { claude, codex })
}

/**
 * Sends the person back to the list when they arrive at a page whose every choice is
 * blocked — **on arrival only**, decided once the page's lists have answered. A page already
 * open that becomes blocked stays, and draws the host's answer in place of its field, so
 * nothing typed is lost.
 */
export const useTurnBack = (door: StartDoor): void => {
  const navigate = useNavigate()
  const decided = useRef(false)
  useEffect(() => {
    if (decided.current || !door.known) return
    decided.current = true
    if (door.off !== undefined) void navigate({ to: "/" })
  }, [door.known, door.off, navigate])
}
