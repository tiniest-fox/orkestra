/**
 * A host's `useStartBlock` for the tier-2 tests of the doors to a new trak: an answer per
 * CLI a test sets, which every caller rerenders on — the way a host that asks again would
 * reach an open page. A test file swaps it into `slots` with `vi.mock`, and resets it after
 * each case.
 */

import { useSyncExternalStore } from "react"
import type { Cli } from "./format/modelName"
import type { StartBlock } from "./slots"

/** What a host might say about Claude — every word of it the host's. */
export const CLAUDE_BLOCK: StartBlock = {
  sentence: "Turns on Claude need a Claude credential, and none is stored for you.",
  action: { label: "Add Claude credential", href: "https://host.example/settings" },
}

let answers: Readonly<Record<Cli, StartBlock | undefined>> = {
  claude: undefined,
  codex: undefined,
}
const listeners = new Set<() => void>()

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Set the answer for one CLI; wrap it in `act` once anything is drawn. */
export const setStartBlock = (cli: Cli, block: StartBlock | undefined): void => {
  answers = { ...answers, [cli]: block }
  for (const listener of listeners) listener()
}

export const useFakeStartBlock = (cli: Cli): StartBlock | undefined =>
  useSyncExternalStore(subscribe, () => answers[cli])
