// Deriving Trak from its event log.
//
// `step` is the single definition of "apply one event": recordFacts its data, then
// let `decide` decide the new state. `replayHistory` and `advance` both go through it,
// so a trak's stored state and its replayed state cannot disagree.

import { Array as Arr, Struct } from "effect"
import type { SessionId } from "../../agent/types/session.js"
import type { CommitSha } from "../../vcs/index.js"
import {
  type ConversationEvent,
  type Event,
  isConversation,
  isSeedEvent,
  isSetupEvent,
  isUnitEvent,
  type SeedEvent,
  type SetupEvent,
  type UnitEvent,
} from "./event.js"

/** A trak's event log. Named, because it is a domain concept, not just an array. */
export type History = readonly Event[]
import { failureSignature } from "./check-progress.js"
import { decide, type Decision } from "./decide.js"
import { type Artifact, type Document, documentOf } from "./outputs/artifact.js"
import type { Correction } from "./outputs/correction.js"
import {
  accumulated,
  type Decided,
  isUnplanned,
  recorded,
  requirementsIn,
  supersededBy,
} from "./outputs/decided.js"
import {
  artifactKey,
  childKey,
  conversationWith,
  ended,
  isCompose,
  isSpawn,
  lastChildKey,
  openingPlan,
  pieceKey,
  planOf,
  type Proposal,
  type ReconsultWhy,
  revise,
  type Step,
  withAsk,
  withoutAsk,
  withStep,
} from "./outputs/proposal.js"
import { stuckDocument } from "./outputs/stuck.js"
import type { Finished } from "./outputs/finished.js"
import { childMerging, planWarrant, warrantFor } from "./attention.js"
import { editedPlan } from "./plan-edit.js"
import { parentKeyOf } from "./projection.js"
import {
  type AutoMerge,
  asGate,
  sameGate,
  atRest,
  composingAt,
  emptyTrak,
  engineWait,
  firstUnrun,
  goalProposalPending,
  handOffPending,
  type Landing,
  mergesPastWait,
  type ReentryCause,
  planEntryOf,
  sharesAfter,
  recomposeAt,
  slotAt,
  stepFiled,
  switchModelAt,
  Mark,
  noteableAt,
  type Slot,
  type SpentNote,
  type Trak,
  type TrakId,
  type TrakState,
  type Warrant,
  waitingPlan,
  COMPOSER,
  writerOf,
  writtenBy,
} from "./trak.js"
import type { MidStepPlan, Withdrawal } from "./outputs/mid-step.js"

/**
 * The composer is owed a turn, and the plan says where: the ask stands in it as the
 * entry that run lands at.
 *
 * **Written when the ask is made, not when its run comes back.** The field alone left
 * the plan with nothing to show for a composer that was already working, so every
 * surface reading the plan pointed at the previous compose until the turn landed. See
 * `withAsk`.
 *
 * A plan is needed to hold one, and a trak asked before it has any is not a gap: the
 * first compose of a trak writes its own entry when it lands, carrying whatever asked.
 */
const asked = (t: Trak, why: ReconsultWhy): Trak =>
  notesFollow(t, {
    ...t,
    reconsult: { why },
    plan: t.plan === undefined ? undefined : withAsk(t.plan, firstUnrun(t), why),
  })

/**
 * `after`, with every pending note moved to where the entry it was left on now stands.
 *
 * **An ask is inserted, and taking one back removes it**, so the entries after the join
 * change position while staying the same entries — and `Trak.notes` is keyed by
 * position. The entry objects survive `withAsk`, `withoutAsk` and `withStep` untouched,
 * so each note is found again by the entry itself rather than by arithmetic on what each
 * of the three did. A note whose entry is gone is kept where it was: only a compose run
 * replaces entries, and it spends every note as it lands.
 */
const notesFollow = (before: Trak, after: Trak): Trak => {
  if (before.notes.size === 0 || before.plan === after.plan) return after
  const was: readonly Step[] = before.plan?.steps ?? []
  const now: readonly Step[] = after.plan?.steps ?? []
  const notes = new Map(
    [...before.notes].map(([i, note]) => {
      const entry = was[i]
      const moved = entry === undefined ? -1 : now.indexOf(entry)
      return [moved < 0 ? i : moved, note] as const
    }),
  )
  return { ...after, notes }
}

/**
 * The composer is owed nothing now, and an ask nothing ran closes with it.
 *
 * **Two ways to reach it, and they discharge the debt for opposite reasons.** The plan
 * answering the ask *began* — the ordinary one, and it drops nothing: the plan that
 * answers landed, its entry holds a session, and the position that just returned is one
 * of the steps it proposed. Or a re-entry named an agent, which runs its own turn and
 * consults nobody, so there is no plan coming to answer anything. See `withoutAsk` for
 * the case the second half exists for, and `spliced` for why the second way is not
 * optional.
 */
const answered = (t: Trak): Trak =>
  notesFollow(t, {
    ...t,
    reconsult: undefined,
    plan: t.plan === undefined ? undefined : withoutAsk(t.plan, firstUnrun(t)),
  })

/**
 * A named agent is owed a turn, and the plan says where: the entry stands at the join,
 * exactly where an ask would have.
 *
 * **`withStep` rather than an append**, and see it for why the two are the same index
 * only for the trak this exists for. A plan is not needed to hold one, unlike an ask: a
 * trak that never composed has nothing to splice into, so the entry becomes the whole
 * plan — the same one-entry shape New Trak's named-agent birth is born holding, reached
 * one rest later.
 *
 * **It goes through `answered` first, and that is not tidiness.** A trak can come to
 * rest still owing the composer a turn: the field is discharged by whatever *begins* the
 * plan that answers it, and a trak abandoned at its plan gate, or after its compose turn
 * failed, produced no such thing — nor does `landFinish`, so *more work on it* answered
 * **nothing to do** comes back to `Finished` with the debt still on it. Left standing,
 * `onWorktreeReady` reads `reconsult` before it reads the plan: the question buys a
 * composer turn on the *previous* sentence, parks at a plan gate, and `landCompose`
 * truncates this entry away as unrun tail. The person's sentence would survive nowhere
 * but the event. The plan half matters as much as the field: an ask whose turn never
 * happened still stands as a compose entry at this very index, and a turn spliced in
 * front of one is answered and then re-planned at the next boundary.
 *
 * **Dropped rather than refused**, deliberately: what a person asking a question of work
 * at rest wants is an answer, and a debt nothing discharged for a whole rest is one
 * nothing was going to. Keeping it would mean refusing the ask while one is outstanding,
 * which is a door somebody has to decide on rather than one to build quietly.
 */
const spliced = (t: Trak, agent: string, what: string): Trak => {
  const at = firstUnrun(t)
  const clear = answered(t)
  return notesFollow(clear, {
    ...clear,
    plan:
      clear.plan === undefined
        ? planOf(openingPlan(agent, what))
        : withStep(clear.plan, at, conversationWith(agent, what)),
  })
}

/**
 * The position whose turn a session filed by a restart, a stop or a filing belongs to.
 * `ConditionRunning` is among them for a log written before conditions were asked,
 * which stands there where it once stood in `AgentWorking` — see `turnAt` in
 * `decide.ts`. On a log written since, no session is minted there to carry.
 */
const turnStep = (s: TrakState): number | undefined =>
  s._tag === "AgentWorking" ||
  s._tag === "CheckRunning" ||
  s._tag === "ConditionRunning" ||
  s._tag === "Stopping"
    ? s.step
    : undefined

/**
 * A session a restart, a stop or a filing carries, filed against the turn it belongs to.
 *
 * A `Failed` trak files against `failedFrom`, the position it failed at: that is the
 * turn a restart re-enters, and a session a person names there is the only repair for
 * a slot holding an id the provider never knew.
 */
const filedSession = (t: Trak, session: SessionId): Trak => {
  const at = t.state._tag === "Failed" ? t.failedFrom : t.state
  if (at === undefined) return t
  if (at._tag === "Composing" || (at._tag === "Stopping" && at.step === undefined)) {
    return { ...t, composerSession: session }
  }
  const step = turnStep(at)
  return step === undefined ? t : withSlot(t, step, { session })
}

/**
 * A trak born holding a plan arrives with the whole of what makes it not run a
 * composer: the plan is already the proposal. A spawn's child carries the rest with
 * it — an origin, and the parent's intent already in the decisions channel. A trak
 * opened with a named agent carries the plan and nothing else, which is why every
 * field but the description is defaulted here
 * rather than assumed. `mode` absent is a log written before the field existed, and
 * `manual` is what all of them ran as — so this is the one default here that is a
 * fact about the past rather than a shape being normalized.
 */
const born = (t: Trak, e: Extract<Event, { _tag: "TrakCreated" }>): Trak => ({
  ...t,
  description: e.description,
  attachments: e.attachments ?? [],
  parent: e.parent,
  mode: e.mode ?? "manual",
  plan: e.plan === undefined ? undefined : planOf(e.plan),
  planAt: e.plan === undefined ? undefined : e.at,
  base: e.base,
  handedOffFrom: e.handedOffFrom,
  goal: e.goal,
  goalBranch: e.goalBranch,
  owner: e.owner,
  autoMerge: e.autoMerge === true ? { sentBack: 0, stopped: undefined } : undefined,
  mergeMethod: e.mergeMethod,
  decisions: e.decisions ?? [],
  inherited: e.artifacts ?? [],
  split: e.split,
})

/**
 * The engine's re-entry of an auto-merging trak, counted — and a conflict's runs to rest
 * with nobody at its gates. A re-entry with no cause is a person's or a goal's, and
 * counts nothing.
 */
const sentBack = (t: Trak, cause: ReentryCause | undefined): Trak =>
  cause === undefined || t.autoMerge === undefined
    ? t
    : {
        ...t,
        autoMerge: { ...t.autoMerge, sentBack: t.autoMerge.sentBack + 1 },
        resolving: cause._tag === "Conflict",
      }

/** The checks the forge holds for approval now, in place of the ones it held before. */
const heldFor = (t: Trak, checks: AutoMerge["held"]): Trak =>
  t.autoMerge === undefined
    ? t
    : {
        ...t,
        autoMerge: {
          ...Struct.omit(t.autoMerge, "held"),
          ...(checks === undefined ? {} : { held: checks }),
        },
      }

/** A child's own merge conflicted with auto-merge on: one send spent, and the gates taken. */
const resolvingConflict = (t: Trak): Trak =>
  t.autoMerge === undefined
    ? t
    : { ...t, autoMerge: { ...t.autoMerge, sentBack: t.autoMerge.sentBack + 1 }, resolving: true }

/** A re-entry through either door — see the `Reentered` arm of `recordFacts`. */
const reentered = (t: Trak, e: Extract<Event, { _tag: "Reentered" }>): Trak =>
  e.agent === undefined
    ? asked(sentBack(t, e.cause), {
        _tag: "Reentered",
        what: e.what,
        ...(e.cause === undefined ? {} : { cause: e.cause }),
        ...(e.base === undefined ? {} : { base: e.base }),
        ...(e.mergeRefused === undefined ? {} : { mergeRefused: e.mergeRefused }),
      })
    : spliced(t, e.agent, e.what)

/** The wait at the join lifted, ahead of whatever re-cuts the plan there. */
const unheld = (t: Trak): Trak => withSlot(t, firstUnrun(t), { waiting: undefined })

/**
 * A check's failure, counted against the ones before it. The comparison lives here
 * rather than in `decide` because this is the only point that sees the previous run
 * and the new failure at once.
 */
const recordCheckFailure = (t: Trak, e: Extract<Event, { _tag: "CheckFailed" }>): Trak => {
  const signature = failureSignature(e.name, e.output)
  const before = slotAt(t, e.step).checkFailures
  return withSlot(t, e.step, {
    checkFailures: {
      count: (before?.count ?? 0) + 1,
      signature,
      repeated: before?.signature === signature,
    },
  })
}

/**
 * The branch landed as `sha`, where an answer carried one. The first sha wins: a
 * later answer naming a different commit is the forge and a local merge disagreeing
 * about one branch, and the earlier, closer fact is the one every reader was already
 * acting on — `onRemoved` settles the same way.
 */
const landedAs = (t: Trak, sha: CommitSha | undefined): Trak =>
  sha === undefined || t.landed !== undefined ? t : { ...t, landed: { sha } }

/**
 * The wait lands on the position it holds, and lifts from it. What the script printed
 * stays on the event, on `EffectsRan`'s rule: a fact about the world — all but the
 * commit the branch landed as, which is a fact about this trak.
 */
const waited = (t: Trak, e: Extract<Event, { _tag: "ConditionsMet" | "ConditionsUnmet" }>): Trak =>
  landedAs(
    withSlot(
      t,
      e.step,
      e._tag === "ConditionsMet"
        ? { waiting: undefined }
        : { waiting: { name: e.name, stopped: e.stopped } },
    ),
    e.merged,
  )

/**
 * A person's replan, as the facts it leaves: the killed turn's session where the press
 * carried one, and the ask — standing alone, or over the ask it displaced.
 *
 * **The session lands first, so the position reads as run.** Only the off-gate press
 * carries one — the route read it before the kill, as a stop does — and `ran` is what
 * `firstUnrun` asks: with the slot empty the interrupted entry is the join, and `asked`
 * would write the ask over it, taking the entry and the model a person picked with it.
 * Written to the event's own step: the take-over read it off the running state, and a
 * race past the turn's ending stays at the same position.
 *
 * **Off a gate, the standing ask is folded in rather than written over.** A replan
 * pressed at a gate replaces whatever stands — the artifact and its complaints were on
 * screen before the person typed. The one that lands off a gate is the raced press: the
 * take-over forked it after the turn it meant to interrupt had ended, and that turn may
 * have sent the plan back — so at `CheckRunning` the step's own `Raised` is standing,
 * and its corrections live here and nowhere else. One ask still stands, and it is the
 * person's; the displaced one rides inside it. Read by the gate, never by whether
 * something stands: a person at a gate replacing a `Raised` whole is the rule, not a
 * collision.
 */
const replanned = (
  t: Trak,
  step: number,
  reason: string,
  sessionId: SessionId | undefined,
): Trak => {
  const interrupted = sessionId === undefined ? t : withSlot(t, step, { session: sessionId })
  const standing = asGate(t.state) === undefined ? t.reconsult?.why : undefined
  return asked(interrupted, {
    _tag: "Replanned",
    step,
    reason,
    ...(standing === undefined ? {} : { displaced: standing }),
  })
}

/**
 * A person's recompose of a failed turn, as the facts it leaves: the failed entry marked
 * as run, and the ask carrying the failure and their note. Nothing where `recomposeAt`
 * names no position — `decide` stands still there too.
 *
 * **The mark lands first**, for `replanned`'s reason one door over: a turn that failed
 * before its CLI minted a session leaves an empty slot, `firstUnrun` names the failed
 * entry as the join, and `asked` would write the ask over it.
 *
 * **A failed composer turn leaves its session behind**: the compose this asks for starts
 * a fresh one, and a pointer still naming the old one is what a later retry of that
 * compose would resume — the conversation this press exists to leave.
 */
const recomposed = (t: Trak, note: string | undefined): Trak => {
  const at = recomposeAt(t)
  if (at === undefined || t.state._tag !== "Failed") return t
  const { kind, error } = t.state
  if (kind !== "agent" && kind !== "provider") return t
  const standing = at === "composer" ? t.reconsult?.why : undefined
  const marked =
    at === "composer" ? { ...t, composerSession: undefined } : withSlot(t, at, { failed: true })
  return asked(marked, {
    _tag: "Recomposed",
    ...(at === "composer" ? {} : { step: at }),
    kind,
    error,
    ...(note === undefined ? {} : { note }),
    ...(standing === undefined ? {} : { displaced: standing }),
  })
}

/**
 * A person's model switch on a step whose CLI could not run, as the facts it leaves: the
 * pick on the step's entry, the entry's `continues` dropped, and the slot's session gone.
 * Nothing where `switchModelAt` names another step or none — `decide` stands still there.
 *
 * **The session goes because a conversation never moves to another CLI**: a session the
 * failed turn filed was minted on the old model, and one the entry borrowed through
 * `continues` was minted on the borrowed entry's. Without either, `mintedAt` stops at this
 * entry, so `modelAt` and `effortAt` read the pick, and the spawn mints a new session.
 */
const modelSwitched = (t: Trak, step: number, model: string): Trak => {
  if (switchModelAt(t) !== step || t.plan === undefined) return t
  const steps = Arr.map(t.plan.steps, (s, i) =>
    i !== step || isSpawn(s) || isCompose(s) ? s : { ...Struct.omit(s, "continues"), model },
  )
  return withSlot({ ...t, plan: { ...t.plan, steps } }, step, { session: undefined })
}

/** The events a person changes a setting with — `settingChanged` records each. */
const SETTINGS = [
  "ModeChanged",
  "HoldChanged",
  "NoteChanged",
  "SkipChecksChanged",
  "AutoMergeChanged",
  "MergeMethodPicked",
  "OwnerChanged",
  "ShareChanged",
] as const

type Setting = Extract<Event, { _tag: (typeof SETTINGS)[number] }>

const isSetting = (e: Event): e is Setting => SETTINGS.some((tag) => tag === e._tag)

/**
 * A person changing how the trak is run — the mode, a one-shot, auto-merge or its method —
 * who owns it, or who it is shared with.
 */
const settingChanged = (t: Trak, e: Setting): Trak => {
  switch (e._tag) {
    // A hold on `manual` promises nothing the mode does not, so setting the mode
    // there takes the hold with it — the person's own rule: coming back to `smart`
    // is a fresh decision about whether they want one.
    case "ModeChanged":
      return { ...t, mode: e.mode, holding: e.mode === "manual" ? false : t.holding }

    // Never pending on `manual`, held here rather than by the route: `holdRoute`
    // reads the mode outside the log permit, so a `ModeChanged{manual}` landing in
    // the gap would otherwise leave a hold nobody can see until the mode moves back.
    case "HoldChanged":
      return { ...t, holding: t.mode !== "manual" && e.holding }

    // Held to `noteableAt` here rather than by the route alone, for the hold's reason:
    // the route reads the trak outside the log permit, and a note landing on a composer
    // already running would be spent by a turn that never read it. Taking one back is
    // never refused.
    case "NoteChanged": {
      const notes = new Map(t.notes)
      if (e.note === undefined) notes.delete(e.step)
      else if (noteableAt(t, e.step)) notes.set(e.step, e.note)
      return { ...t, notes }
    }

    // No clamp, unlike the hold: every mode runs its checks, so the switch means the
    // same thing on each.
    case "SkipChecksChanged":
      return { ...t, skippingChecks: e.skipping }

    // On is a fresh start: the count back to 0 and any stop cleared. Off takes the
    // resolve's claim on every gate with it, so its next gate is the run mode's.
    case "AutoMergeChanged":
      return e.on
        ? { ...t, autoMerge: { sentBack: 0, stopped: undefined } }
        : { ...t, autoMerge: undefined, resolving: false }

    case "MergeMethodPicked":
      return { ...t, mergeMethod: e.method }

    case "OwnerChanged":
      return { ...t, owner: e.to }

    // `shared` never goes back: once someone else has been let in, who said what stays named.
    case "ShareChanged":
      return {
        ...t,
        shares: sharesAfter(t.shares, e.user, e.to),
        shared: t.shared || e.to !== "none",
      }
  }
}

/**
 * Where setup stands — `recordFacts` for the three setup events. The turn a failure killed
 * has its session filed as `TurnFailed`'s is, so a retry resumes that conversation. A
 * failure with no session — a turn killed before its CLI announced one, which wrote
 * nothing to resume — leaves whatever session the position already held, so the retry
 * resumes that or, with none, starts a new one.
 */
const setupRecorded = (t: Trak, e: SetupEvent): Trak => {
  if (e._tag === "SetupStarted") return { ...t, setup: "running" }
  if (e._tag === "SetupPassed") return { ...t, setup: "passed" }
  const failed: Trak = { ...t, setup: "failed" }
  if (e.sessionId === undefined) return failed
  return e.step === undefined
    ? { ...failed, composerSession: e.sessionId }
    : withSlot(failed, e.step, { session: e.sessionId })
}

/**
 * Where the seed stands — `recordFacts` for the three seed events. The turn a failure killed
 * has its session filed as `setupRecorded` files one, and a failure with none keeps the
 * position's as `setupRecorded` does.
 */
const seedRecorded = (t: Trak, e: SeedEvent): Trak => {
  if (e._tag === "SeedStarted") return { ...t, seed: "running" }
  if (e._tag === "SeedPassed") return { ...t, seed: "passed" }
  const failed: Trak = { ...t, seed: "failed" }
  if (e.sessionId === undefined) return failed
  return e.step === undefined
    ? { ...failed, composerSession: e.sessionId }
    : withSlot(failed, e.step, { session: e.sessionId })
}

/**
 * The events that end a turn something cut off, each carrying the session it was talking
 * to — the one fact the log genuinely could not have had until now. Filed against the
 * state the trak was in when it was: `AgentWorking`/`CheckRunning` share the session in
 * that position's slot, `Composing` keeps its own on the trak, and anything else means no
 * session was ever minted for that turn.
 *
 * All carry it, from the same record, and for a stop — `StopRequested`, or `Stopped` on a
 * log from before it — it is what the whole interruption is for: the message a person
 * types at the gate it opens resumes that conversation rather than starting over.
 * `FilingAsked` needs it for the turn it re-enters at once — the step files what *that*
 * conversation worked out. The difference is *when* the record is read — a restart reads
 * it inside the drive, the others before the kill that clears it — and by here that
 * difference is spent.
 */
const carriesSession = (
  e: Event,
): e is Extract<
  Event,
  { readonly _tag: "Restarted" | "StopRequested" | "Stopped" | "FilingAsked" }
> =>
  e._tag === "Restarted" ||
  e._tag === "StopRequested" ||
  e._tag === "Stopped" ||
  e._tag === "FilingAsked"

/** Where a unit of the trak's checkout stands, for the next preparation of it. */
const unitFacts = (t: Trak, e: UnitEvent): Trak => {
  switch (e._tag) {
    case "CheckoutRemade":
      return { ...t, units: new Map() }
    case "UnitStarted":
      return { ...t, units: new Map(t.units).set(e.unit, "running") }
    case "UnitPassed":
      return { ...t, units: new Map(t.units).set(e.unit, "passed") }
    // Not a pass: the next preparation judges the unit's place again, and runs it where it
    // applies there.
    case "UnitSkipped": {
      const units = new Map(t.units)
      units.delete(e.unit)
      return { ...t, units }
    }
    case "UnitFailed":
      return { ...t, units: new Map(t.units).set(e.unit, "failed") }
  }
}

/** Absorb the event's *data* into the trak. Says nothing about state. */
const recordFacts = (t: Trak, e: Exclude<Event, SetupEvent | SeedEvent>): Trak => {
  if (carriesSession(e)) return e.sessionId === undefined ? t : filedSession(t, e.sessionId)
  if (e._tag === "ServerRequested") return onServerRequested(t, e)
  if (isConversation(e)) return conversationFacts(t, e)
  if (isUnitEvent(e)) return unitFacts(t, e)
  // A person changing how the trak is run, or whose it is — see `settingChanged`.
  if (isSetting(e)) return settingChanged(t, e)
  switch (e._tag) {
    case "TrakCreated":
      return born(t, e)

    case "ComposerReturned": {
      // The run that lands has read what was handed up since the last one — see
      // `Trak.handUps` for the run prompted before it arrived.
      const withSession = { ...t, composerSession: e.sessionId, handUps: [] }
      // A composer run that asked instead of proposing was an attempt at the
      // position its entry will land at, and it is counted there — the same fact
      // `onAgentReturned` records for a step that asked, at the position it ran at.
      // `firstUnrun` is that position: `landCompose` writes this run's session at
      // the very index the ask stands at, and nothing runs between two rounds of one
      // question, so the count is per run rather than per trak.
      //
      // Two things read it: `unanswered` in `attention.ts`, which is the only thing
      // that can spend a turn on the strength of it, and the gate on the plan this run
      // is about to write — a composer that had to ask is one the person was in.
      if (e.output.type === "proposal") {
        return landCompose(withSession, t, e.sessionId, e.output, e.at)
      }
      // **The answer that says the work is done lands too**, and it has to: it is a run
      // of the entry that asked for it rather than a way around one. Counted as an
      // attempt instead would leave the entry with no session — reading as a turn that
      // never happened, and standing in `firstUnrun`'s way at the one moment the plan
      // has to be able to run out.
      if (e.output.type === "finished") return landFinish(withSession, t, e.sessionId, e.output)
      return bumpIteration(withSession, firstUnrun(t))
    }

    case "AgentReturned":
      return onAgentReturned(t, e)

    case "ChecksPassed": {
      // Something changed, so the budget is fresh: a step whose checks fail
      // again later is failing about something new, and should get the same
      // chances to fix it as it got the first time. The skip is spent by the run that
      // honoured it and by nothing else — the event says whether this one did.
      const fresh = withSlot(t, e.step, { checkFailures: undefined })
      return e.skipped === undefined ? fresh : { ...fresh, skippingChecks: false }
    }

    case "CheckFailed":
      return recordCheckFailure(t, e)

    // The three actions that leave a fact behind. Everything else a human does is
    // read out of the log when someone asks.
    //
    // A skip has to be on the trak because the step it names never runs and so
    // never writes anything of its own that a later prompt could notice the
    // absence of. A replan has to be because it is what the composer is answering,
    // and by the time it is asked this event is two behind.
    //
    // Recorded before `decide` has ruled on it, like every other fact here. Either
    // at a gate that does not offer it settles `Failed{engine}`, and the entry
    // rides along on a trak that has stopped.
    //
    // An approval carrying edits is the third, and only at the plan gate: the plan it
    // enters is the proposal with the person's edits laid over it, so they land before
    // `decide` reads which entry comes first. The tail starts at `firstUnrun` — the
    // entry after the compose run that proposed it.
    case "HumanActed":
      return pressFacts(noteDropped(t, e), e)

    case "WorktreeReady":
      return { ...t, worktree: e.worktree }

    // The door closes here as well as at `AgentReturned`, and this is the half
    // that is easy to miss: a spawn position produces no `AgentReturned` at all,
    // so a plan that opens on one would leave the field set and re-splice at the
    // next commit boundary — forever, because each splice drops `children` and
    // spawns again.
    case "ChildrenSpawned":
      return recordSpawned(answered(t), e.step, e.ids)

    // The ids beside the descriptions they were opened for, at the compose entry
    // that handed them off — none on a goal's trak, whose hand-off went to its goal.
    // Once here, `handOffPending` reads no for good.
    case "HandedOff":
      return withSlot(t, e.step, { handedOff: { base: e.base, ids: e.ids ?? [] } })

    // Once here, `goalOwed` reads no for this entry for good.
    case "GoalOpened":
      return withSlot(t, e.step, { goalOpened: e.goal })

    // The plan's title alone. A trak with no plan has no title to change, and a later
    // composer turn's plan carries its own, so the last of the two on the log wins.
    case "Retitled":
      return t.plan === undefined ? t : { ...t, plan: { ...t.plan, title: e.title } }

    // Facts only: neither `decisions` nor `artifacts` moves here. See
    // `ChildrenJoined`, which is the one moment the batch enters both.
    case "ChildLanded":
      return recordLanding(t, e)

    case "ChildRefiled":
      return recordRefiled(t, e)

    // A spawn has no gate, so its note fires at the join.
    case "ChildrenJoined":
      return noteFired(joinChildren(t, e.step), e.step)

    // A merge made here under a `merged` or `deployed` wait is that wait passing, so
    // the sha lands as a forge's would; under none it rides `Closing` — see `Trak.landed`.
    case "WorkMerged":
      return engineWait(t) === undefined ? t : landedAs(t, e.sha)

    case "ConditionsMet":
    case "ConditionsUnmet":
      return waited(t, e)

    // The wait lifts as a met answer lifts it — the step is about to run — and what
    // it was waiting on stays on the slot for the step's prompt. The commit the
    // re-asked `merged` found lands as any answer's does.
    case "WaitSkipped":
      return landedAs(withSlot(t, e.step, { waiting: undefined, skippedWait: e.name }), e.merged)

    // **Nothing to record, and that is the rule rather than a gap.** What an effect
    // printed is a fact about a world nothing here owns, so putting it on the trak
    // would invite `decide` to route on it — see `EffectsRan`. It stays where it
    // landed, on the event, for a surface to render with the time it ran.
    case "EffectsRan":

    // Nothing to record either: what the script said is on the event, and where the
    // trak stopped is the state `decide` returns for it — `CheckFailed`'s bookkeeping
    // has no twin here, because an effect failing never re-enters the agent and so
    // nothing is counting rounds of it.
    case "EffectFailed":

    // Nothing to record, and here the absence is the point: a run a person ended is
    // not a failure, so it neither counts against `checkFailures` nor clears it.
    case "ChecksCancelled":

    // Nothing to record: the commit belongs to the branch that is already on the
    // trak. A plan running out where the composer said it would used to be caught
    // here and turned into a reason to ask it again; the composer writes that down
    // as a compose entry now, and reaching one is entering a step.
    case "WorkCommitted":

    // None records a fact the trak needs. The reason a trak failed — git's, at
    // either end or at the merge — is carried by the state `decide` returns.
    // `Abandoned`, `Closed` and `Merged` join it: what each declares is carried
    // by the states `decide` returns for it, which is where a reader already looks
    // for why a trak stopped.
    // `WorktreeRemoved` too, and it is the one worth stating: `Trak.worktree`
    // deliberately keeps naming the checkout and the branch that have just gone.
    // Both are where the work *was* — the archive deleted the branch with the
    // checkout — and naming them is what lets a reader say what was taken away.
    // `ChangesDropped` with them: what was dropped is on the event for a reader, and
    // the ending it leads to is the state `decide` returns.
    case "WorktreeFailed":
    case "MergeFailed":
    case "WorktreeRemoved":
    case "Abandoned":
    case "Closed":
    case "Merged":
    case "ChangesDropped":
      return t

    // A person sent a failed turn to the composer — see `recomposed`.
    case "Recomposed":
      return recomposed(t, e.note)

    // A person moved a step that could not run onto another model — see `modelSwitched`.
    case "ModelSwitched":
      return modelSwitched(t, e.step, e.model)

    // The composer is asked from the refused position — the first unrun, since the
    // turn never began — and the reason rides along for its prompt.
    case "StepRefused":
      return asked(t, { _tag: "Refused", step: e.step, reason: e.reason })

    // The merge disagreed, so the composer is asked from the end of what ran —
    // which for a finished trak is the whole plan, so the resolution appends. The
    // paths ride along because the composer's prompt is their only reader, and by
    // then this event is behind us. `into` with them, and it is the destination's
    // name — the composer's prompt is where that name becomes the resolving step's
    // instruction, which is the only channel reaching a step at all.
    //
    // A child merging itself counts the conflict as one send and runs the resolution
    // with nobody at its gates, as a pull request's conflict does — see `childMerging`.
    case "Conflicted":
      return asked(childMerging(t) ? resolvingConflict(t) : t, {
        _tag: "Conflicted",
        paths: e.paths,
        ...(e.into === undefined ? {} : { into: e.into }),
      })

    // The world came back, and the event says which door it came through.
    //
    // **No agent named: the composer is asked from the end of what ran.** Nothing that
    // ran is replaced, which is what keeps one piece of work reading as one record —
    // every slot survives and no artifact key can collide, however many times a trak is
    // re-entered. `what` rides along because the composer's prompt is its only reader,
    // and by then this event is behind us.
    //
    // **An agent named: that turn stands in the plan instead**, at the same join and on
    // the same terms — one conversational entry whose instruction is the sentence. No
    // composer is owed a turn, so no `reconsult` is set, and `onWorktreeReady` therefore
    // enters the plan rather than composing. See `spliced`.
    //
    // **A wait at the join goes first, through either door.** The entry it held is
    // the unrun tail both doors replace — the composer re-cuts from here, a named
    // agent stands here — so the fact would be left on an index that now names
    // something else. Cleared rather than read around, for `Slot.waiting`'s reason.
    case "Reentered":
      return reentered(unheld(t), e)

    // The trak stays where it is, and the sweep asks nothing more of the forge about it.
    case "AutoMergeStopped":
      return t.autoMerge === undefined
        ? t
        : { ...t, autoMerge: { ...t.autoMerge, stopped: e.cause } }

    case "AutoMergeHeld":
      return heldFor(t, e.checks)

    // The session the failed turn was talking to, filed so a retry resumes that
    // conversation instead of paying to rebuild it. `step` absent means the
    // composer, which has no position and so no slot — its session sits on the
    // trak itself. The event carries the index rather than the state being read
    // for it, because unlike `Restarted` this arrives while the turn it
    // describes is still the current one.
    case "TurnFailed": {
      if (e.sessionId === undefined) return t
      return e.step === undefined
        ? { ...t, composerSession: e.sessionId }
        : withSlot(t, e.step, { session: e.sessionId })
    }

    // `unheard`'s, which runs over every event after this.
    case "MessageWaiting":
    case "MessageDelivered":
      return t

    // An observation of how long a preparation took, which nothing replays.
    case "StageTimed":
      return t
  }
}

/** The composer's conversation: what a person said to it, what it proposed, and what came of it. */
const conversationFacts = (t: Trak, e: ConversationEvent): Trak => {
  switch (e._tag) {
    case "ComposerAsked":
      return {
        ...t,
        composerMessages: [
          ...t.composerMessages,
          {
            id: e.id,
            message: e.message,
            attachments: e.attachments ?? [],
            ...writtenBy(e.by),
          },
        ],
      }

    case "ComposerConversed":
      return conversed(t, e.sessionId, e.read)

    case "MidStepProposed":
      return midStepProposed(t, e)

    // A stop the mode already approved is carried out under the same event, and finds
    // nothing waiting — the plan is on the trak already.
    case "MidStepApproved": {
      const waiting = waitingPlan(t)
      const stood = e.sessionId === undefined ? t : filedSession(t, e.sessionId)
      return waiting?.id === e.id && turnStep(t.state) === waiting.step
        ? midStepApplied(stood, waiting, e.at)
        : stood
    }

    case "HandOffProposed":
      return {
        ...t,
        handOffProposals: [
          ...t.handOffProposals,
          { id: e.id, description: e.description, outcome: { _tag: "Proposed" } },
        ],
      }

    case "HandOffDecided":
      return {
        ...t,
        handOffProposals: t.handOffProposals.map((h) =>
          h.id !== e.id || h.outcome._tag !== "Proposed"
            ? h
            : {
                ...h,
                outcome:
                  e.opened === undefined
                    ? { _tag: "Kept", told: false }
                    : { _tag: "Opened", trak: e.opened },
              },
        ),
      }
  }
}

/**
 * What a conversation turn of the composer leaves: its session, which is the trak's one
 * composer session from now on, and what it read taken off the list of what it owes. A turn
 * that names no session — it failed before one started — leaves the trak's as it was.
 */
const conversed = (t: Trak, session: SessionId | undefined, read: readonly string[]): Trak => ({
  ...t,
  composerSession: session ?? t.composerSession,
  composerMessages: t.composerMessages.filter((m) => !read.includes(m.id)),
  handOffProposals: t.handOffProposals.map((h) =>
    h.outcome._tag === "Kept" && read.includes(h.id)
      ? { ...h, outcome: { _tag: "Kept", told: true } }
      : h,
  ),
})

/**
 * A plan the composer's conversation proposed beside a running step: applied at once where
 * the run mode takes the plan gate, and waiting otherwise, holding the step.
 *
 * **The mode is asked as the plan gate asks it** — `warrantFor` of the compose entry the
 * plan lands on — so a mid-step plan stops exactly where an ordinary plan would, and the
 * mark it leaves is the one an ordinary plan's would be. A plan already waiting is
 * replaced: the composer proposing again is its answer to whatever was asked of it.
 *
 * **Waiting, it holds the step** — the one-shot `holding` a person's Hold sets, so the
 * step stops at its gate whatever the mode says, and is spent the way that hold is. Where
 * a person's hold already stands, the hold is theirs and this plan does not lift it.
 */
const midStepProposed = (
  t: Trak,
  e: Extract<Event, { readonly _tag: "MidStepProposed" }>,
): Trak => {
  const replaced: Trak = {
    ...withdrawnAll(t, "replaced"),
    composerSession: e.sessionId,
  }
  const plan: MidStepPlan = {
    id: e.id,
    step: e.step,
    proposal: e.proposal,
    running: e.running,
    outcome: { _tag: "Waiting" },
    held: false,
  }
  const applied = midStepApplied({ ...replaced, midStep: [...replaced.midStep, plan] }, plan, e.at)
  const why =
    replaced.reconsult === undefined && turnStep(t.state) === e.step
      ? warrantFor(applied, e.step + 1)
      : undefined
  if (why !== undefined) return { ...applied, marks: new Map(applied.marks).set(e.step + 1, why) }
  const held = !replaced.holding && replaced.mode !== "manual"
  return {
    ...replaced,
    midStep: [...replaced.midStep, { ...plan, held }],
    holding: replaced.holding || held,
  }
}

/**
 * Where each pending note goes as a mid-step plan lands — `kept` on the trak, or
 * `replaced`, spent onto the plan's compose entry.
 *
 * **Every note after the running step is replaced**: those are the entries this plan
 * replaces, and `composer-converse.md` showed each to the turn that proposed it —
 * `noteableAt` refuses any left after that turn was owed.
 *
 * **The running step's own follows the fate.** Under `continue` and `interrupt` the step
 * runs on to its own gate, so its note stays where it is. Under `stop` the step runs again
 * as the rerun entry the plan puts after its compose entry, so the note moves there, to
 * the gate of the step the person left it on. A stop that lands while the turn works
 * commits the step with no gate at all — `keepStep` — and one that lands once the turn
 * has ended still reaches the step's own gate, but the rerun follows from it, so the note
 * waits for the rerun in both. Where there is no rerun, because the stopped entry was a
 * spawn, it is spent with the rest: no gate is left for it to wait at.
 */
const notesBeside = (
  notes: ReadonlyMap<number, string>,
  plan: MidStepPlan,
  reruns: boolean,
): {
  readonly kept: ReadonlyMap<number, string>
  readonly replaced: readonly (readonly [number, string])[]
} => {
  const stopped = plan.running.fate === "stop"
  const own = notes.get(plan.step)
  const before = [...notes].filter(([i]) => i < plan.step || (i === plan.step && !stopped))
  const moved: readonly (readonly [number, string])[] =
    stopped && reruns && own !== undefined ? [[plan.step + 2, own]] : []
  const replaced = [...notes].filter(
    ([i]) => i > plan.step || (i === plan.step && stopped && !reruns),
  )
  return { kept: new Map([...before, ...moved]), replaced }
}

/**
 * A mid-step plan laid over the trak's plan: everything up to the running step kept, then
 * a compose entry for the conversation's run, then what it proposed — the plan any
 * proposal lands as, joined after the running step rather than at the first unrun entry.
 *
 * Only ever applied while the step runs, so the plan's first entry — its fate — always
 * means something: a stop puts the step run again on the composer's instruction in front
 * of the proposal, and an interrupt waits on `Trak.messages` for the running turn, written
 * as the composer's. A plan whose step finished first is never applied: approving the
 * step's document sends it back to be reworked — see `reworked`.
 *
 * The compose entry is filed under the conversation's session, so it reads as run and the
 * entry after the running step is the plan's first.
 */
const midStepApplied = (t: Trak, plan: MidStepPlan, at: number | undefined): Trak => {
  const steps = t.plan?.steps ?? []
  const entry = steps[plan.step]
  const session = t.composerSession
  if (entry === undefined || session === undefined) return t
  const compose: Step = { type: "compose" }
  const rerun: readonly Step[] =
    plan.running.fate === "stop" && !isCompose(entry) && !isSpawn(entry)
      ? [{ agent: entry.agent, instruction: plan.running.instruction }]
      : []
  const join = plan.step + 1
  const { kept, replaced } = notesBeside(t.notes, plan, rerun.length > 0)
  const landed = withSlot(
    {
      ...t,
      notes: kept,
      plan: revise([...steps.slice(0, join), compose, ...rerun], plan.proposal),
      planAt: at,
      midStep: t.midStep.map((p) =>
        p.id === plan.id ? { ...p, outcome: { _tag: "Applied" } } : p,
      ),
      holding: plan.held ? false : t.holding,
    },
    join,
    {
      session,
      ...(plan.proposal.ambiguity === undefined ? {} : { ambiguity: plan.proposal.ambiguity }),
      handOffs: [],
      goal: undefined,
      spentNotes: spentAt(t, replaced),
    },
  )
  const told =
    plan.running.fate === "interrupt"
      ? {
          messages: [
            ...landed.messages,
            {
              id: plan.id,
              message: plan.running.message,
              attachments: [],
              ...writtenBy(COMPOSER),
            },
          ],
        }
      : {}
  return { ...bumpIteration(landed, join), ...told }
}

/** Every waiting mid-step plan taken off the table for `why`, lifting the hold it put on. */
const withdrawnAll = (t: Trak, why: Withdrawal): Trak => {
  const waiting = waitingPlan(t)
  if (waiting === undefined) return t
  return {
    ...t,
    midStep: t.midStep.map((p) =>
      p.id === waiting.id ? { ...p, outcome: { _tag: "Withdrawn", why } } : p,
    ),
    holding: waiting.held ? false : t.holding,
  }
}

/**
 * Is the trak still at the running step a waiting plan was proposed beside — running it,
 * checking it, standing at one of its gates, or failed there? Anywhere else, it has left.
 */
const atStep = (t: Trak, step: number): boolean => {
  const s = t.state._tag === "Failed" ? t.failedFrom : t.state
  if (s === undefined) return false
  if (s._tag === "AwaitingHuman") return s.step === step
  return turnStep(s) === step
}

/**
 * A waiting plan withdrawn because the trak left its step some other way than the step's
 * own gate sending it back to be reworked — a reconsult the step raised, a person's replan, a stop that ended
 * the trak, a skip, a gate taken with the hold released. The ordinary plan gate is where
 * whatever happens next is decided, and a plan written against a step that is no longer
 * running is a stale one; withdrawing costs a composer turn only where it is.
 */
const leftStep = (t: Trak): Trak => {
  const waiting = waitingPlan(t)
  if (waiting === undefined) return t
  if (t.reconsult !== undefined) {
    return withdrawnAll(t, t.reconsult.why._tag === "Replanned" ? "replanned" : "reconsulted")
  }
  return atStep(t, waiting.step) ? t : withdrawnAll(t, "left")
}

/** Does this ask, or one it displaced, name the rework of the plan `id`? */
const reworks = (why: ReconsultWhy | undefined, id: string): boolean => {
  if (why === undefined) return false
  if (why._tag === "Reworked") return why.plan === id
  return why._tag === "Replanned" || why._tag === "Recomposed" || why._tag === "Noted"
    ? reworks(why.displaced, id)
    : false
}

/**
 * A plan being reworked, settled: `replaced` once the composer files the plan that reworks
 * it — which then stands at the ordinary plan gate — and `left` where the ask for the
 * rework is gone with nothing filed, or the trak came to rest first. A composer turn that
 * asks a question, or fails and is sent back, leaves it with the composer.
 */
const reworkSettled = (t: Trak, e: Event): Trak => {
  const plan = t.midStep.find((p) => p.outcome._tag === "Reworking")
  if (plan === undefined) return t
  const why: Withdrawal | undefined =
    e._tag === "ComposerReturned" && e.output.type === "proposal"
      ? "replaced"
      : atRest(t.state) || !reworks(t.reconsult?.why, plan.id)
        ? "left"
        : undefined
  return why === undefined
    ? t
    : {
        ...t,
        midStep: t.midStep.map((p) =>
          p.id === plan.id ? { ...p, outcome: { _tag: "Withdrawn", why } } : p,
        ),
      }
}

/** Every waiting message moved to `returned`, after whatever was returned before. */
const handedBack = (t: Trak): Pick<Trak, "messages" | "returned"> => ({
  messages: [],
  returned: [...t.returned, ...t.messages.map((m) => m.message)],
})

/**
 * What an event does to the messages nobody has read — `Trak.messages` and
 * `Trak.returned`, kept apart from `recordFacts` because every arm here is about
 * those two fields and nothing else.
 *
 * **A stop hands them back and sends none**: the gate a stop opens takes `Chat`, and
 * `heldChat` would otherwise spend a turn on them the moment after a person asked the
 * agent to stop. A check ended by a person is the same press at the other running
 * state. **A `Chat` takes them with it** — `chatWith` has put them in its text,
 * whether `heldChat` wrote it or a person did at a gate where some still waited.
 * Any other press leaves them for the turn it starts, and withdraws the offer of
 * what was handed back.
 */
const unheard = (t: Trak, e: Event): Trak => {
  if (e._tag === "MessageWaiting") {
    const waiting = {
      id: e.id,
      message: e.message,
      attachments: e.attachments ?? [],
      ...writtenBy(writerOf(e)),
    }
    return { ...t, messages: [...t.messages, waiting], returned: [] }
  }
  if (e._tag === "MessageDelivered") {
    return { ...t, messages: t.messages.filter((m) => m.id !== e.id) }
  }
  if (e._tag === "StopRequested" || e._tag === "Stopped" || e._tag === "ChecksCancelled") {
    return { ...t, ...handedBack(t) }
  }
  if (e._tag === "HumanActed") {
    return { ...t, messages: e.action._tag === "Chat" ? [] : t.messages, returned: [] }
  }
  return e._tag === "Reentered" ? { ...t, returned: [] } : t
}

/**
 * The gate this event took with nobody reading it, if it took one — the entry it let
 * through and what the rule read.
 *
 * **The same two questions `decide` just asked, asked again of the same trak**, rather
 * than inferred from the states either side: `acceptStep` asks `runsUnattended` of the
 * position whose checks passed, and the proposal arm asks `planRunsUnattended` of the
 * plan that landed. Nothing else takes a gate on the engine's own account — a question
 * answered unattended and a conversation ended unattended are turns, not gates, and a
 * child's ending is `endsUnattended`'s and lands on no entry.
 *
 * `undefined` everywhere else, including the two events arriving in a state that
 * `decide` refuses: a stamp on a gate that was not taken would be a mark on nothing.
 */
const gateTaken = (t: Trak, e: Event): readonly [at: number, why: Warrant] | undefined => {
  if (e._tag === "ChecksPassed" && t.state._tag === "CheckRunning") {
    const why = warrantFor(t, t.state.step)
    return why === undefined ? undefined : [t.state.step, why]
  }
  // A finish carrying a hand-off or a goal takes the plan gate as a proposal does — see
  // `onComposerOutput`; one without takes no gate on any mode, so there is nothing
  // to stamp.
  if (
    e._tag === "ComposerReturned" &&
    (e.output.type === "proposal" ||
      (e.output.type === "finished" && (handOffPending(t) || goalProposalPending(t)))) &&
    t.state._tag === "Composing"
  ) {
    return planWarrant(t)
  }
  return undefined
}

/**
 * Did this decision accept the entry a hold is holding, so the hold has done its job?
 *
 * A hold holds the step that is running or gated — a spawn is not one — and is spent by
 * that step being accepted, never by a gate opening on it. A step that asks, chats, gives up or fails
 * its checks has advanced nothing, and the person who pressed is still to accept it;
 * spending the hold as the gate opened is what handed a second artifact, filed after
 * they chatted there, straight to the mode. Three transitions accept, and nothing else:
 *
 * - `Committing` — `keepStep`, the funnel approving, skipping and a recompose from a
 *   gate with a document on the table all pass through. The recompose is the one worth
 *   naming: a person breaking out of the plan still accepts the step's work, because
 *   `onHumanAction` keeps it before the composer runs — so the hold is spent and the
 *   replacement plan's gate is the mode's. A recompose from a gate with nothing filed
 *   goes straight to `Composing` and keeps the hold, which is this rule rather than an
 *   exception to it: nothing was accepted. **Not
 *   from `Joining`**: a spawn's children landing goes through the same funnel, but a
 *   spawn has no human gate on any mode, so nothing stood and nothing was accepted. A
 *   hold that reaches a spawn passes over it and holds the first entry after it that
 *   has a gate.
 * - `Approve` at `AwaitingProposal`, or at `AwaitingComposerChat` with a plan standing —
 *   `enterStep` with no commit, so its own arm, and
 *   one that reads the event rather than where it lands: approving enters whatever the
 *   first unrun entry is — a step, a spawn, a compose entry the composer scheduled, or
 *   nothing left — and `Chat` at the same gate lands on `Composing` too, so the pair of
 *   states cannot tell an approved compose entry from a plan sent back. A plan the mode
 *   enters unattended never had a hold pending: `planRunsUnattended` reads it.
 * - rest — nothing is left to hold. **Not `Integrating`**: on a child the plan running
 *   out is followed by `endsUnattended`, which reads the hold to decide whether the
 *   child merges or archives itself or holds at `Finished` for a person, and that
 *   ending is the stop the press was made for. Spending the hold on the way into
 *   `Integrating` had an `auto` child end itself one event later. `Finished` is at
 *   rest, so a top-level trak's hold is spent there, one event after it would have been.
 *
 * A restart re-issues `Committing` from `Failed`, which is the same acceptance retried,
 * so a hold pressed on the failed trak is kept for the next one.
 * Pressing Hold at an open gate needs no case of its own: `HoldChanged` reaches none of
 * these, so it holds the gated step by construction.
 */
const accepted = (from: TrakState, e: Event, to: TrakState): boolean => {
  if (takesPlanFrom(from)) return e._tag === "HumanActed" && e.action._tag === "Approve"
  if (from._tag === to._tag) return false
  if (to._tag === "Committing") return from._tag !== "Failed" && from._tag !== "Joining"
  return atRest(to)
}

/**
 * The entry the acceptance was of, or nothing: a step kept is its step, a plan entered
 * is the compose entry `planWarrant` names, and reaching rest accepts no
 * entry at all.
 */
const acceptedEntry = (t: Trak, from: TrakState, to: TrakState): number | undefined =>
  to._tag === "Committing" ? to.step : takesPlanFrom(from) ? planEntryOf(t) : undefined

/** The composer's two gates an `Approve` takes the standing plan at. */
const takesPlanFrom = (from: TrakState): boolean =>
  from._tag === "AwaitingProposal" || from._tag === "AwaitingComposerChat"

/** What a press leaves on the trak — see the `HumanActed` arm of `recordFacts`. */
const pressFacts = (t: Trak, e: Extract<Event, { readonly _tag: "HumanActed" }>): Trak => {
  const action = e.action
  if (action._tag === "Skip") {
    return withSlot(t, e.step, { skipped: true, skipNote: action.message })
  }
  if (action._tag === "Approve") {
    // Approve at the gate of a step a plan waited beside accepts only the step's document.
    // The plan goes back to the composer with that document in hand — the ask `decide`
    // turns into a compose at the step's boundary, as a replan's is — and the plan it
    // files there takes the ordinary plan gate. See `reworked`.
    const waiting = waitingPlan(t)
    if (
      waiting !== undefined &&
      t.state._tag === "AwaitingHuman" &&
      stepFiled(t, t.state.step) &&
      t.state.step === waiting.step &&
      e.step === waiting.step
    ) {
      return reworked(t, waiting)
    }
    return action.edits === undefined || t.plan === undefined || t.state._tag !== "AwaitingProposal"
      ? t
      : { ...t, plan: editedPlan(t.plan, firstUnrun(t), action.edits) }
  }
  if (action._tag === "AnswerServer") return answeredServer(t, e.step, action.connected)
  return action._tag === "Replan" ? replanned(t, e.step, action.reason, e.sessionId) : t
}

/**
 * A waiting plan sent back to the composer by the approval of its step's document: marked
 * `Reworking`, and the composer asked again from the step's boundary with it.
 *
 * **Never applied here, and that is the decision rather than a shortcut.** The plan was
 * written before the document existed, so approving the two at once would approve a plan
 * nobody had read against it. The hold the plan put on the step is spent by the step being
 * accepted, as any hold is — see `accepted`.
 */
const reworked = (t: Trak, plan: MidStepPlan): Trak =>
  asked(
    {
      ...t,
      midStep: t.midStep.map((p) =>
        p.id === plan.id ? { ...p, outcome: { _tag: "Reworking" } } : p,
      ),
    },
    { _tag: "Reworked", step: plan.step, plan: plan.id },
  )

/**
 * A turn that asked rather than filed, as a `permission` envelope does: its session is
 * what both answers resume, the door closes behind it, and it counts as an attempt.
 */
const onServerRequested = (
  t: Trak,
  e: Extract<Event, { readonly _tag: "ServerRequested" }>,
): Trak => {
  const requested = withSlot(t, e.step, {
    session: e.sessionId,
    serverRequests: [
      ...slotAt(t, e.step).serverRequests,
      { server: e.server, reason: e.reason, connected: undefined },
    ],
  })
  return bumpIteration(answered(requested), e.step)
}

/**
 * The owner's answer, on the request it answers — the last one at the position, where it
 * is still open. Anything else is left alone: `decide` refuses an answer with no open
 * request, and a fact written for it would outlive the refusal.
 */
const answeredServer = (t: Trak, step: number, connected: boolean): Trak => {
  const requests = slotAt(t, step).serverRequests
  const open = requests.at(-1)
  if (open === undefined || open.connected !== undefined) return t
  return withSlot(t, step, { serverRequests: [...requests.slice(0, -1), { ...open, connected }] })
}

/**
 * What a step's turn leaves on the trak: its session, the door it closes, its
 * document, its requirements and its attempt count.
 *
 * Its own function because `recordFacts` is a switch and this arm is most of it —
 * five facts from one event, each with a reason of its own.
 */
const onAgentReturned = (t: Trak, e: Extract<Event, { readonly _tag: "AgentReturned" }>): Trak => {
  const withSession = withSlot(t, e.step, {
    session: e.sessionId,
    // Whatever the last envelope that carries one said. An artifact re-filed after a
    // failing check reports again, and the newest answer is the one about the work
    // that is now on the table; `stuck`, `questions` and prose carry no rung and
    // leave whatever stands, because none of them reaches a gate this bears on.
    ...(e.output.type === "artifact" && e.output.ambiguity !== undefined
      ? { ambiguity: e.output.ambiguity }
      : {}),
    // The command a permission gate's yes quotes, from the envelope that opened it.
    // Prose leaves it standing, as it leaves the rung; any other envelope clears it.
    ...(e.output.type === "message"
      ? {}
      : { permission: e.output.type === "permission" ? e.output.command : undefined }),
  })
  // A step running is the plan that answers the composer beginning, so the door
  // closes behind it. Closed here rather than at the gate because the plan gate
  // still needs it to know where approving starts running. Left open, the next
  // plan gate would splice at a position two plans ago.
  const shut = answered(withSession)
  // A conversational reply is not an attempt at the step's work, so it does
  // not count as one — three exchanges about one artifact should not report
  // "attempt 4". The session is still recorded, which is what continuity
  // needs. It answers nothing either: the human is still standing at the gate
  // they spoke from, or in the conversation itself.
  //
  // **This is why `resumeFrom` cannot key off `attempt > 0` alone.** A
  // conversational step's first turn is prose, so its attempt count is still
  // zero when the human replies — and a reply that mints a fresh session
  // discards the conversation it is a reply to. See `SpawnStep`.
  if (e.output.type === "message") return withSession
  const out = e.output
  if (out.type !== "artifact" && out.type !== "stuck") return bumpIteration(shut, e.step)
  const step = t.plan?.steps[e.step]
  const key = step === undefined ? undefined : artifactKey(step, e.step)
  // Artifacts are derived from the log — there is no ArtifactWritten event.
  //
  // The document, not `artifactText` of it: absorbing an event must not throw
  // away what the log knows. Rendering is a view, and every reader that wants
  // prose asks for it — see outputs/artifact.ts. Keyed by position and agent,
  // so a step re-run by a chat or a failed check replaces its own artifact
  // while a plan that names the same agent twice files two.
  //
  // **A `stuck` account files like anything else.** It used to be dropped, on the
  // grounds that a later agent reading "here's why I couldn't do the breakdown" under
  // `1-breakdown` would be reading the wrong thing confidently — but that is an argument
  // about what a *reader* should be shown, answered at write time where it cannot be
  // undone. What a step produced is the record; who sees it is `visibleArtifacts`'.
  // Its three named fields are its sections, so nothing here needs a second shape.
  //
  // The requirements land beside the artifact and never inside it: they accumulate
  // in log order and survive both a document that never gets filed and a step
  // the plan later replaces. `key` is the provenance a human reads — derived
  // here rather than written by the agent, because the event already says which
  // step it came from. A later attempt at the same key is unioned in rather than
  // appended whole, or every re-run after a failing check would file the list
  // again — see `accumulated`.
  const withArtifact =
    key === undefined
      ? shut
      : {
          ...withSlot(shut, e.step, {
            filed: out.type,
            filings: slotAt(shut, e.step).filings + 1,
          }),
          artifacts: new Map(shut.artifacts).set(
            key,
            out.type === "artifact" ? documentOf(out) : stuckDocument(out),
          ),
          decisions: accumulated(
            shut.decisions,
            requirementsIn(out).map((d) => recorded(d, key, supersededBy(d))),
          ),
        }
  // Asked last, so it survives the closing above: this event opens the door rather
  // than answering it, and a turn that raises something again re-asks from where it
  // now stands.
  //
  // The join is the unrun tail, so nothing that ran is dropped — and the route
  // itself waits for the approval gate and the commit after it, because an
  // artifact a person sends back must not have bought a composer turn.
  //
  // **A `stuck` account never gets here.** It may carry requirements, which land on
  // the intent above; what it may not do is send the plan back to the composer,
  // because it is a trak stopping in front of a person.
  const raised = out.type === "artifact" ? raisedBy(out) : undefined
  const withRaised =
    raised === undefined
      ? withArtifact
      : asked(withArtifact, { _tag: "Raised", step: e.step, ...raised })
  return bumpIteration(withRaised, e.step)
}

/**
 * What this artifact puts in front of the composer, or `undefined` when it puts
 * nothing there — which is most artifacts.
 *
 * One of two writers of `Raised` — `joinChildren` is the other, for what a child handed
 * up — and the one place the *at least one of the two is non-empty* invariant has to be
 * checked, since the join writes only when it has something. Both channels go in one
 * reason because only one ask may stand at a time; see `ReconsultWhy`.
 *
 * **Only `unplanned_work` gets here, and that is the whole of the split** — see
 * `isUnplanned`. Every entry lands on the standing list above whatever its kind, and
 * `composer.md` injects that whole list on a fresh session, so a settled constraint
 * reaches the composer either way. What it no longer does is wake it now.
 *
 * A non-routing entry does not ride the payload either, for the same reason: the
 * composer already has it, and carrying it twice would say a step raised work nobody
 * planned when it had settled something and moved on — which is a gate, in
 * `attention.ts`, as well as a planning turn.
 *
 * **Legacy `uncovered_work` feeds the requirements half and nothing else.** It never
 * landed on the intent, and replay has to take the route the trak actually took —
 * folding it in would give every stored trak an intent it never had. It routes
 * unchanged: it is the channel `unplanned_work` was named after.
 */
const raisedBy = (
  out: Artifact,
):
  | { readonly requirements: readonly string[]; readonly corrections: readonly Correction[] }
  | undefined => {
  // `?? uncovered_work` reads off the field's presence rather than off the filtered
  // length: an envelope that filed requirements and nothing unplanned among them has
  // raised nothing, and must not fall through to a legacy key it never wrote.
  const requirements =
    out.requirements?.filter(isUnplanned).map((r) => r.text) ?? out.uncovered_work ?? []
  const corrections = out.corrections ?? []
  return requirements.length === 0 && corrections.length === 0
    ? undefined
    : { requirements, corrections }
}

/**
 * The ids a spawn position minted.
 *
 * It overwrites rather than appends, because a restart re-issues `SpawnChildren`
 * and that hands back the same ids it minted the first time — a second list would
 * double every child.
 *
 * Overwriting cannot lose a landing, and that is `decide`'s guarantee rather than
 * this function's care: `Spawning` is the only state this event applies in, and a
 * trak that has not left `Spawning` has had nothing come back. Anywhere else it is
 * `unexpected`.
 */
const recordSpawned = (t: Trak, step: number, ids: readonly TrakId[]): Trak =>
  withSlot(t, step, { children: ids.map((id) => ({ id, landing: undefined })) })

/** One child's return, against the place in the list the spawn entry gave it. */
const recordLanding = (t: Trak, e: Extract<Event, { readonly _tag: "ChildLanded" }>): Trak => {
  const runs = slotAt(t, e.step).children
  // A landing at a position with no record of a spawn: nothing to write it into,
  // and `decide` is what rules on the event rather than this. Empty rather than
  // absent is the test now that the slot is total — same question, since a spawn
  // entry always names at least one child.
  if (runs.length === 0) return t
  const landing = {
    branch: e.branch,
    sha: e.sha,
    artifacts: landedArtifacts(t, e),
    decisions: e.decisions,
    handUp: e.handUp,
  }
  return withSlot(t, e.step, {
    children: runs.map((r, i) => (i === e.child ? { id: r.id, landing } : r)),
  })
}

/**
 * Every document the child filed, under its own keys — or, from a log written
 * before the landing carried keys, its last document under the key its spawn entry
 * implies. See `lastChildKey`.
 */
const landedArtifacts = (
  t: Trak,
  e: Extract<Event, { readonly _tag: "ChildLanded" }>,
): readonly (readonly [string, Document])[] => {
  if (e.artifacts !== undefined) return e.artifacts
  const step = t.plan?.steps[e.step]
  const child = step !== undefined && isSpawn(step) ? step.children[e.child] : undefined
  return e.artifact === undefined || child === undefined ? [] : [[lastChildKey(child), e.artifact]]
}

/**
 * The whole batch, at one position, on the way out of a spawn.
 *
 * **Every child folds, including one that produced nothing usable** — a ruled-out
 * approach is often the most valuable thing a dropped piece produces, and the bar
 * for what counts as a decision is already what keeps per-child implementation
 * noise out.
 *
 * **Every document a child filed** files here, under the piece's name by the
 * child's own key, in the order the child's plan gave them — so a piece of two
 * steps hands back both, and the parent's next step can read how the second was
 * reached. One name per child rather than one per position, because parallel
 * review lenses are all `review` and a shared name would have them overwrite each
 * other.
 *
 * Provenance is stamped here, which is what makes the decisions `Decided` on the
 * wire and `Recorded` on the trak: the child wrote what it decided, and the
 * parent is what knows where that sits.
 *
 * **What a child handed up asks the composer, exactly as a step's `unplanned_work`
 * does.** A `Raised` naming the spawn position, with every hand-up as its requirements
 * half — so `reconsultHere` matches at this boundary and the commit runs out into a
 * compose rather than into the next entry. Nothing lands it on the intent: the child
 * step that found it already filed it there, and it came home with the child's
 * decisions. No gate here either — a person has already stood at the child step that
 * raised it, and the re-cut plan takes the ordinary plan gate.
 */
/**
 * Where a child's `supersedes` lands on the parent: the child named keys of its
 * own trak, and this trak files those documents somewhere else.
 *
 * A document the child filed itself is under the piece's name here, like the
 * document; one the child was born holding is the parent's own, under the key the
 * parent filed it by. Anything else is left as written: a requirement id is already
 * the parent's — one the child inherited is the same id here, and one of the child's
 * own was rewritten to what this trak calls it before it was sent, `handedDecisions`
 * — and a key the child's plan replaced has no home here either, so inventing one
 * would put the note on the wrong file.
 */
const landedNames = (landing: Landing, piece: string, d: Decided): readonly string[] =>
  supersededBy(d).map((named) =>
    landing.artifacts.some(([k]) => k === named)
      ? pieceKey(piece, named)
      : (parentKeyOf(named) ?? named),
  )

/**
 * A landed child came back again: what it filed since goes onto the landing it came
 * back with, and — once the join has passed — onto the trak.
 *
 * **Before the join, the landing carries it.** The batch enters the trak at one
 * moment, `joinChildren`, reading the slot's landings — so amending this child's is
 * what puts a re-entered sibling's later work into the same fold, in the same order,
 * as its first. After the join no fold is coming, so the documents go under the
 * piece's name and the decisions are stamped with it here, as the join does.
 *
 * **The hand-up never splices an ask.** The join's `Raised` is written at a boundary
 * the join owns; a refiling arrives in whatever state the parent is parked in, and an
 * ask written at `firstUnrun` there stands in front of the entry the plan holds
 * next — a step resting on a `merged` wait among them, which the sweep then answers
 * for the compose entry instead and walks past. It goes onto `Trak.handUps`, and the
 * next composer turn, whatever asks for it, is shown it. The landing keeps it too —
 * the later judgment standing in for the earlier, as `handedUp` reads it.
 */
const recordRefiled = (t: Trak, e: Extract<Event, { readonly _tag: "ChildRefiled" }>): Trak => {
  const step = t.plan?.steps[e.step]
  const runs = slotAt(t, e.step).children
  const run = runs[e.child]
  const child = step !== undefined && isSpawn(step) ? step.children[e.child] : undefined
  // Nothing landed to add to: `decide` rules on the event, and this absorbs facts.
  if (run?.landing === undefined || child === undefined) return t
  const landing: Landing = {
    ...run.landing,
    artifacts: [...run.landing.artifacts, ...e.artifacts],
    decisions: [...run.landing.decisions, ...e.decisions],
    handUp: e.handUp ?? run.landing.handUp,
  }
  const amended = withSlot(t, e.step, {
    children: runs.map((r, j) => (j === e.child ? { id: r.id, landing } : r)),
  })
  if (beforeJoin(t, e.step)) return amended
  const key = childKey(e.step, e.child, child)
  const artifacts = new Map(t.artifacts)
  for (const [k, doc] of e.artifacts) artifacts.set(pieceKey(key, k), doc)
  const decisions = [
    ...t.decisions,
    ...e.decisions.map((d) => recorded(d, key, landedNames(landing, key, d))),
  ]
  const handUps = e.handUp === undefined ? t.handUps : [...t.handUps, e.handUp]
  return { ...amended, artifacts, decisions, handUps }
}

/**
 * Is the spawn at `step` still waiting on its children, with the join yet to come?
 * `failedFrom` answers for a parent stopped there, whose restart re-parks it.
 */
const beforeJoin = (t: Trak, step: number): boolean => {
  const at = t.state._tag === "Failed" ? t.failedFrom : t.state
  return (
    at !== undefined &&
    (at._tag === "AwaitingChildren" || at._tag === "Joining") &&
    at.step === step
  )
}

const joinChildren = (t: Trak, i: number): Trak => {
  const step = t.plan?.steps[i]
  const runs = slotAt(t, i).children
  // Unreachable: `decide` only issues `JoinChildren` from a spawn position whose
  // children have all landed. Nothing to fold is nothing to do, rather than a
  // failure — this absorbs facts and `decide` is what rules on them.
  if (step === undefined || !isSpawn(step) || runs.length === 0) return t
  const artifacts = new Map(t.artifacts)
  const decisions = [...t.decisions]
  const handedUp: string[] = []
  for (const [j, run] of runs.entries()) {
    const child = step.children[j]
    const landing = run.landing
    if (child === undefined || landing === undefined) continue
    const key = childKey(i, j, child)
    for (const [k, doc] of landing.artifacts) artifacts.set(pieceKey(key, k), doc)
    for (const d of landing.decisions) {
      decisions.push(recorded(d, key, landedNames(landing, key, d)))
    }
    if (landing.handUp !== undefined) handedUp.push(landing.handUp)
  }
  const joined = { ...t, artifacts, decisions }
  return handedUp.length === 0
    ? joined
    : asked(joined, { _tag: "Raised", step: i, requirements: handedUp, corrections: [] })
}

/**
 * The note left on `step` fired: taken off `Trak.notes` and made the composer's ask,
 * carrying whatever ask stood — the step's own `Raised`, or what a spawn's children handed
 * up — inside it, so both reach the composer on one turn. Nothing where no note is left.
 */
const noteFired = (t: Trak, step: number): Trak => {
  const note = t.notes.get(step)
  if (note === undefined) return t
  const notes = new Map(t.notes)
  notes.delete(step)
  const standing = t.reconsult?.why
  return asked(
    { ...t, notes },
    { _tag: "Noted", step, note, ...(standing === undefined ? {} : { displaced: standing }) },
  )
}

/**
 * A person's press at the gate of the step a note is left on, accepting that step: Approve
 * or Skip drops the note — the person stood at the gate and chose not to recompose — and
 * Recompose carries it as its reason, prefilled on the sheet, so the composer does not read
 * it twice. Any other press, and a press anywhere else, leaves it.
 */
const noteDropped = (t: Trak, e: Extract<Event, { readonly _tag: "HumanActed" }>): Trak => {
  const a = e.action._tag
  if (t.state._tag !== "AwaitingHuman" || t.state.step !== e.step || !t.notes.has(e.step)) return t
  if (a !== "Approve" && a !== "Skip" && a !== "Replan") return t
  const notes = new Map(t.notes)
  notes.delete(e.step)
  return { ...t, notes }
}

/** Every note pending, as the compose run about to re-cut the plan spends them. */
const notesShown = (t: Trak): readonly SpentNote[] => spentAt(t, [...t.notes])

/** Notes by position, in plan order, each named by the entry it was left on. */
const spentAt = (t: Trak, notes: readonly (readonly [number, string])[]): readonly SpentNote[] =>
  [...notes]
    .sort(([a], [b]) => a - b)
    .map(([i, note]) => {
      const entry = t.plan?.steps[i]
      return { at: entry === undefined ? `step ${i}` : artifactKey(entry, i), note }
    })

/**
 * One position's slot, changed — everything else it holds is kept.
 *
 * The only writer. `slotAt` supplies the base, so a position nothing has
 * happened at yet is written the same way as one being updated.
 */
const withSlot = (t: Trak, position: number, change: Partial<Slot>): Trak => ({
  ...t,
  slots: new Map(t.slots).set(position, { ...slotAt(t, position), ...change }),
})

const bumpIteration = (t: Trak, step: number): Trak =>
  withSlot(t, step, { iterations: slotAt(t, step).iterations + 1 })

/**
 * The composer's run, landed on its entry in the plan, with the steps it proposed
 * appended after it.
 *
 * **The entry is normally already there** — `withAsk` wrote it when something asked, or
 * the composer proposed it as the last entry of a plan that stops short — and this fills
 * it in by writing the session into its slot. Only a run with no entry to land on writes
 * one, which is the first compose of a trak.
 *
 * **One entry per composer *run*, not per event.** A run can return more than once — it
 * asks `questions`, a person answers, it returns a proposal; or a person chats at the
 * plan gate and it revises. Every composer turn on a trak resumes one session, so the
 * session alone cannot tell a second turn of one run from a second run: `composeHead`
 * asks whether the entry holding it is the one standing last before the join. Both cases
 * reduce to the same sentence: *keep everything up to and including this run's own entry,
 * then append its steps.*
 *
 * **Nothing is dropped that ran, and nothing that ran is renumbered**, so no slot needs
 * truncating: unrun entries never had one. Re-doing work is a *new entry at a new index*,
 * which is what keeps a rescuing agent out of the stuck conversation it was hired to
 * arrive without — nothing has to drop a slot to arrange it.
 *
 * **A fresh session is what the shape gives an entry, and no longer what it guarantees.**
 * An entry may name `continues`, which asks for the conversation that produced the
 * document it is fixing — still holding what it wrote, which is the whole of why the fix
 * is cheap. `SpawnStep` resolves the name; a name that resolves to nothing starts fresh,
 * so the default survives every way of getting it wrong.
 */
const landCompose = (
  t: Trak,
  before: Trak,
  session: SessionId,
  revised: Proposal,
  at: number | undefined,
): Trak => {
  const head = composeHead(t, before, session)
  // The entry's own position — the last of the head either way.
  //
  // The run's rung lands here rather than being read off the event at the gate, because
  // `warrants` is recomputed whenever a surface draws it and an event is not where it
  // could look. **And the turn is counted**, exactly as a step's filing turn is: a
  // composer that asked first, or one a person chatted with and had revise, has spent
  // more than one turn at this position, which is what `attention.ts` reads.
  // The anchor every wait on the new tail counts from — see `Trak.planAt`.
  const landed = withSlot({ ...t, plan: revise(head, revised), planAt: at }, head.length - 1, {
    session,
    ...(revised.ambiguity === undefined ? {} : { ambiguity: revised.ambiguity }),
    // Whole, every time — see `Slot.handOffs`: a revision that says nothing has
    // withdrawn what the last one said. A plan proposes no goal, so it withdraws one.
    handOffs: revised.handOff ?? [],
    goal: undefined,
    spentNotes: notesShown(t),
  })
  return bumpIteration({ ...landed, notes: new Map() }, head.length - 1)
}

/**
 * The composer's run, landed on its entry, with nothing appended after it — the answer
 * that says the work is already done.
 *
 * **The same landing as a plan's, which is the whole of why it needs no route of its
 * own.** The entry gets its session and so reads as run, the unrun tail it was going to
 * replace goes, and `firstUnrun` therefore lands past the last entry — where `decide`
 * already knows what to do with a plan that has run out.
 *
 * No rung is recorded: this answer carries none, and the one gate it can take — the
 * plan gate, where it hands work off — is asked about the hand-off rather than a rung.
 */
const landFinish = (t: Trak, before: Trak, session: SessionId, answer: Finished): Trak => {
  const head = composeHead(t, before, session)
  const landed = withSlot({ ...t, plan: ended(t.plan, t.description, head) }, head.length - 1, {
    session,
    handOffs: answer.handOff ?? [],
    goal: answer.goal,
    spentNotes: notesShown(t),
  })
  return bumpIteration({ ...landed, notes: new Map() }, head.length - 1)
}

/**
 * The entries a landing composer run keeps: everything that ran, then its own entry
 * last. What follows the head is the run's answer — a proposal's steps, or nothing.
 */
const composeHead = (t: Trak, before: Trak, session: SessionId): readonly Step[] => {
  const steps = t.plan?.steps ?? []
  // Which entry this run lands at — `composingAt` says how that is told, and the same
  // answer is stamped on the return for a surface to read.
  //
  // **Filled in, not appended beside**, wherever that entry is already a compose: one
  // standing at the join — the composer's own scheduled re-cut, or the ask `withAsk` wrote
  // when something asked — and the run whose plan is on the table, which drops the steps
  // it proposed last time so this answer replaces them. That last is told by the entry
  // holding this session *and* standing last before the join, never by the session alone:
  // every composer turn on a trak resumes one session, so an older compose entry holds it
  // too, and landing there would truncate every step that ran since.
  const at = composingAt(before, session)
  const here = steps[at]
  if (here !== undefined && isCompose(here)) return steps.slice(0, at + 1)
  return [...steps.slice(0, at), { type: "compose", ...whyOf(before) }]
}

/**
 * The reason on an entry being written here rather than filled in: a trak that had no
 * plan to hold an ask when it was asked. Absent for a first compose, which nothing asked
 * for.
 */
const whyOf = (t: Trak): { readonly why?: ReconsultWhy } =>
  t.reconsult === undefined ? {} : { why: t.reconsult.why }

/**
 * What an event does to `Trak.stopped`: a turn that returns replaces its session's
 * entry with what it stopped, which is nothing for nearly every turn.
 *
 * **Only a return clears an entry.** A turn that failed may have died before the
 * session read its prompt, and the retry is told again rather than never.
 */
const haltedBy = (t: Trak, e: Event): Trak => {
  if (e._tag !== "AgentReturned" && e._tag !== "ComposerReturned") return t
  if (e.stopped === undefined && !t.stopped.has(e.sessionId)) return t
  const stopped = new Map(t.stopped)
  if (e.stopped === undefined) stopped.delete(e.sessionId)
  else stopped.set(e.sessionId, e.stopped)
  return { ...t, stopped }
}

/**
 * The trak without `AutoMerge.held` wherever the forge sweep would not ask about it again,
 * and the trak as it stands otherwise. Nothing but the sweep clears it, so one kept past
 * the sweep's last pass — a send-back, a stop, a landing, a wait the merge does not
 * answer — would say a person is needed for good.
 */
const holdKept = (t: Trak): Trak =>
  t.autoMerge?.held === undefined ||
  (t.state._tag === "Finished" &&
    t.autoMerge.stopped === undefined &&
    t.landed === undefined &&
    mergesPastWait(t))
    ? t
    : { ...t, autoMerge: Struct.omit(t.autoMerge, "held") }

export const applyEvent = (
  t: Trak,
  e: Event,
): { readonly trak: Trak; readonly decision: Decision } => {
  const facts = isSetupEvent(e)
    ? setupRecorded(t, e)
    : isSeedEvent(e)
      ? seedRecorded(t, e)
      : recordFacts(t, e)
  const absorbed = stopHeld(haltedBy(unheard(facts, e), e), e)
  const decision = decide(absorbed, e)
  // The gate is recorded here, beside the state and from the same decision, so
  // `replayHistory` and `advance` cannot disagree about it any more than they can
  // about the state itself.
  const gateId = parkedBy(absorbed, decision.next)
  // Recorded here for the same reason and in the same breath as `gate`: this is
  // the only point that sees both the state the trak was in and the decision
  // that took it out of there. `absorbed.state` is still the pre-event state —
  // `decide` returns the new one, it does not assign it.
  //
  // A second failure keeps the first one's position rather than recording
  // `Failed` as the place to go back to. Anything at all can arrive at a trak
  // that has already stopped — an out-of-order event from a caller replaying by
  // hand becomes `Failed{engine}` — and filing the older `Failed` here would
  // destroy the only record of where the work actually was, leaving `restartFrom`
  // with a position it can do nothing with. So `failedFrom` is never itself a
  // `Failed`, which is what keeps every failure retryable.
  //
  // Not carried forward past a retry: a retry's `next` is the position itself, so
  // leaving `Failed` clears this by construction.
  const failedFrom =
    decision.next._tag === "Failed"
      ? absorbed.state._tag === "Failed"
        ? absorbed.failedFrom
        : absorbed.state
      : undefined
  // Stamped here for `gateId`'s reason: this is the moment the rule was asked, and
  // what it read is what a document nobody read has to say for itself. Read back off
  // the trak later, a change of mode would rewrite marks on documents already filed.
  const taken = gateTaken(absorbed, e)
  // A hold is one press for one step. It holds the step running or gated when it was
  // pressed, every gate that step reaches stands, and the hold is spent by that step
  // being accepted — see `accepted`.
  const spent = absorbed.holding && accepted(absorbed.state, e, decision.next)
  const holding = absorbed.holding && !spent
  // Recorded where the hold is spent, for `taken`'s reason: a surface reading the log
  // back cannot tell a held step from one the mode took.
  const heldAt = spent ? acceptedEntry(absorbed, absorbed.state, decision.next) : undefined
  // **One mark per entry, and it is the last gate that entry reached** — which `set` on
  // a map keyed by entry says on its own. The hold is written last, so it wins where
  // both would land on one entry. That replacement fires where a plan gate is reached a
  // second time on a compose entry the mode already took — a replan interrupted and
  // re-parked — and a hold then holds the plan until it is approved. The other
  // direction has no path today: the mode takes no gate on an entry while a hold is
  // pending (`warrantFor` refuses), and nothing brings the trak back to a gate on a
  // step it has accepted. The order is settled anyway, so the rule survives that moving.
  const marked = taken === undefined ? absorbed.marks : new Map(absorbed.marks).set(...taken)
  // A note on the step whose gate the mode just took fires — see `Trak.notes`. Never at a
  // gate that stood for a person: `taken` is only ever a gate nobody read.
  const settled: Trak = {
    ...absorbed,
    state: decision.next,
    failedFrom,
    holding,
  }
  const moved =
    e._tag === "ChecksPassed" && taken !== undefined ? noteFired(settled, taken[0]) : settled
  return {
    trak: {
      ...holdKept(reworkSettled(leftStep(moved), e)),
      gateId,
      logged: absorbed.logged + 1,
      // A conflict's re-entry is over once the trak rests: the next one the engine makes
      // sets it again.
      resolving: absorbed.resolving && !atRest(decision.next),
      marks: heldAt === undefined ? marked : new Map(marked).set(heldAt, Mark.Held()),
      // A trak at rest has no turn left to hear anything, so what waited is the
      // person's again.
      ...(atRest(decision.next) ? handedBack(absorbed) : {}),
    },
    decision,
  }
}

/**
 * `Trak.gateId` once the event at `t.logged` has taken the trak to `next`: kept where the
 * trak stood at that same gate already, and that event's index where it parks anew.
 */
const parkedBy = (t: Trak, next: TrakState): number | undefined => {
  const gate = asGate(next)
  if (gate === undefined) return undefined
  const was = asGate(t.state)
  return was !== undefined && t.gateId !== undefined && sameGate(was, gate) ? t.gateId : t.logged
}

/**
 * A turn's own ending that raced a stop's kill holds the step, on every mode but `manual`,
 * where a gate already stands.
 *
 * The turn finished before the kill reached it, so what it filed is filed — but the person
 * asked the trak to stop, so a mode that would take the gate it opens must not. A hold is
 * exactly that, and is spent the way a pressed one is: by the step being accepted, so its
 * checks' gate stands too and the step after it is the mode's again. Only the endings
 * that open a gate: a failed turn parks at `Failed` on every mode.
 */
const stopHeld = (t: Trak, e: Event): Trak =>
  t.state._tag === "Stopping" &&
  (e._tag === "AgentReturned" || e._tag === "ComposerReturned") &&
  t.mode !== "manual"
    ? { ...t, holding: true }
    : t

export const replayHistory = (id: TrakId, history: History): Trak =>
  history.reduce((t, e) => applyEvent(t, e).trak, emptyTrak(id))

/**
 * The state the trak stood in as each event landed, index for index — what a reader needs
 * where the event itself does not say, such as who a press at a nominal step was made to.
 */
export const statesBefore = (id: TrakId, history: History): readonly TrakState[] => {
  const states: TrakState[] = []
  let t = emptyTrak(id)
  for (const e of history) {
    states.push(t.state)
    t = applyEvent(t, e).trak
  }
  return states
}
