// types: the record a CLI's hooks keep around each call that can change the checkout,
// and what the engine makes of it.

import type { CallChange } from "./provider-event.js"

/**
 * One call as a hook saw it, read from what the CLI hands the hook. `change` is the call's
 * own count where the hook's copy of the answer carries one — a Claude `Edit` inside a
 * delegation, whose answer the stream writes as `null`. `background` is a shell command
 * the CLI left running after it answered, whose later writes no window holds.
 */
export interface HookedCall {
  readonly call: string
  readonly shell: boolean
  readonly background: boolean
  readonly change: CallChange | undefined
}

/**
 * One line of the hook log: a hook ran `before` or `after` `call`, and the checkout
 * then held `tree`, a git tree in the turn's private object directory. `tree` is absent
 * where the snapshot could not be taken — the checkout is not a git repository, or git
 * failed. `opened` is the hook before the call starting, ahead of its snapshot, and
 * carries no tree.
 */
export interface CallMark {
  readonly at: "opened" | "before" | "after"
  readonly call: HookedCall
  readonly tree: string | undefined
}

/** Two snapshots whose `git diff-tree --numstat` is a count. */
export interface TreePair {
  readonly from: string
  readonly to: string
}

/**
 * What the engine can say about one answered call from the hook log.
 *
 * - `own` is the call's own pair, where it ran alone and is not a background command.
 * - `overlapped` is set where another call's window crossed this one's, so `own` is
 *   absent: no snapshot can split what two calls wrote at once.
 * - `shared` is the pair spanning every call in the overlapping set, from the first
 *   snapshot before to the last after, once every one of them has ended. `key` names the
 *   set, so its count is carried by one outcome and not by each.
 */
export interface CallAttribution {
  readonly hooked: CallChange | undefined
  readonly own: TreePair | undefined
  readonly overlapped: boolean
  readonly shared: (TreePair & { readonly key: number }) | undefined
}
