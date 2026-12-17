/**
 * The presses on the finished position, the box that sends the trak back, and the two
 * endings that have none.
 *
 * **The box stands open above the row wherever the state takes more work** — `doors`, from
 * `changesOffered`. What is typed there, with whatever was ticked on the pull-request half,
 * goes to the Orchestrator as a `compose`, which the engine turns into a re-entry at rest. There is no door to press first, so nothing on this
 * surface asks a person to choose who reads it.
 *
 * **The row holds one press, the ending, at its right edge**, in one cell `endingCell`
 * decides: a ghost *Checking GitHub…* while the forge's answer can still decide it, then
 * Merge, a loud Archive, the `⋯` holding Archive, or nothing.
 *
 * **Only the ending is loud** — the box's Send is quiet, because at a desk the box is always
 * there; in a phone's sheet the Send is the sheet's one act, and loud — `AskMore`. A
 * row whose cell is the `⋯` or empty has no loud press, because nothing on it is the next
 * step.
 *
 * **The band sits on the pane's bottom edge, always** — `FinishedFoot` — with the box inside
 * it, above the row, and its Send at its own foot.
 *
 * **On a phone the band is two lines at most, under its status lines.** The first holds
 * *Ask more* — which opens the box in a sheet, `AskMore` — and the ending, each half the
 * width; the `⋯` joins them where it is the ending, or where no second line is drawn. The
 * second, only while a pull request is open on a trak that can take auto-merge, is the
 * auto-merge switch filling the line, with the `⋯` at its right edge. Pinned, the inline box
 * and an open pull request's row made a band taller than a 375×667 pane; flowed at the
 * card's end, it cost the card a screen of scrolling.
 *
 * **Merge carries its destination in its label**, because a host merge goes into whatever
 * branch the daemon's machine is standing on. It is shown before it is honoured, and until
 * the preview answers the button says so rather than naming a branch it is guessing at.
 *
 * **And it says when the merge will not go in**, off the same preview. The press is the
 * same press either way — it attempts the merge and the outcome decides — so a stale
 * prediction costs a label and never a path. What changes is that pressing it plans a
 * resolution instead of putting the work in, which is worth knowing first.
 *
 * **A pull request open on the branch puts its own merge in the ending cell**, from the
 * moment the pane's whole answer is in hand: `MergeSplit`, GitHub's split button, live on
 * GitHub's own verdict, with the `⋯` holding Archive beside it. **The band says why GitHub
 * will not merge**, on a line above the row in GitHub's wording, and once the forge reports
 * the merge the cell is the loud Archive. GitHub's refusal of a press goes in the refusal
 * line above the row.
 *
 * **Auto-merge's switch stands before that merge press**, on a trak that can take it —
 * `AutoMergePress`, with a line above the row naming the method it will merge by. The
 * picker in the header offers the same switch; the band is where a person deciding to merge
 * is already looking.
 *
 * **Archive always confirms first.** Either trigger opens `components/Confirmation` —
 * floated above the row for the loud press, in the menu's own popover for the `⋯` — with
 * the row and the box still visible underneath. The trigger
 * stays live while the panel is open rather than `disabled`: a disabled crimson press
 * paints its ink at 1.47:1, and the open panel is what says which press was taken. The
 * panel's one line is the whole scope, and it changes with what is true: a merged trak's
 * merge commit stays, an unmerged branch's work goes, a branch nothing was committed to
 * has nothing to lose, and a held step is dropped.
 *
 * **Every ending with a pane offers the box, `Merged` included**: a merged trak is exactly
 * the one somebody has a question about afterwards. `controls.ts` decides it and carries why.
 *
 * **A refusal is drawn only where its own press is.** `useMerge` lives on the page, so a
 * mutation error outlives the state it was earned at — the merge's is gated on the cell
 * holding Merge. The archive's refusal draws inside its own confirmation panel. The send's
 * draws under the box, beside the Send at its foot. **One merge refusal leaves the band**: a
 * child's dirty parent is plated above the card by `FinishedView`, with the press that
 * commits it, and `refusedAbove` is the pane saying so.
 *
 * **With something ticked, the box's way out is *Clear***: it removes every tick, so no
 * press on this surface can be pressed and change nothing. A pick survives the press that
 * moved the trak on, so `doors` gates the box itself — the pane above draws its ticks off
 * that one answer too.
 */

import type { KeyboardEvent, ReactNode } from "react"
import { useState } from "react"
import { Archive, GitMerge, MessageSquarePlus } from "lucide-react"
import Button from "../../../../components/Button"
import ConfirmSheet from "../../../../components/ConfirmSheet"
import GitHubRefusal from "../../../../components/GitHubRefusal"
import Confirmation from "../../../../components/Confirmation"
import MenuItem from "../../../../components/MenuItem"
import OverflowMenu from "../../../../components/OverflowMenu"
import AutoMergePress from "./AutoMergePress"
import MergeSplit, { CheckingPress } from "./MergeSplit"
import AskMore from "./AskMore"
import ChangeRequest from "./ChangeRequest"
import FinishedFoot from "./FinishedFoot"
import type { EndingCell } from "../finished"
import { archiveScope, pullMergeWords, REENTRY_WORDS } from "../finished"
import type { PullMerge } from "../../pull-request/pullRequest"
import { pickedBase, reentryBody } from "../../pull-request/picks/reentryBody"
import type { Picked } from "../../pull-request/picks/reentryBody"
import type { Archiving } from "../../useArchive"
import type { Merge } from "../merge/useMerge"
import type { PullMerging } from "../merge/useMergePullRequest"
import type { MergeMethodPick } from "../merge/useSetMergeMethod"
import { mergeHoldsLine } from "../../../../format/mergeHolds"
import type { Changes } from "./useReenter"
import type { AutoMergeDto } from "../../../../api/types"
import { autoMergeNotice, autoMerging } from "../../autoMerge"
import type { AutoMergeSetting } from "../../run-mode/useSetAutoMerge"

/** Auto-merge as the band offers it: where it stands, and the press that turns it. */
export interface AutoMergeOffer {
  readonly value: AutoMergeDto | undefined
  readonly setting: AutoMergeSetting
}

/** The refusal the last press earned, in the header's own shape — plus the files, when a
 *  dirty host checkout is what refused it and the person has to go and act on them. */
const Refused = ({
  said,
  files,
}: {
  readonly said: string | undefined
  readonly files: readonly string[]
}): ReactNode =>
  said === undefined ? null : (
    <div role="alert" className="flex flex-col gap-1 text-sm text-tone-bad">
      <span>{said}</span>
      {files.map((file) => (
        <span key={file} className="truncate pl-2 font-mono text-2xs text-fg-muted">
          {file}
        </span>
      ))}
    </div>
  )

/** GitHub's reason it will not merge — the waiting tone, its headline in weight. */
const BlockedLine = ({ pull }: { readonly pull: PullMerge | undefined }): ReactNode => {
  if (pull?.verdict?._tag !== "Blocked") return null
  const { lead, text } = mergeHoldsLine(pull.verdict.holds)
  return (
    <p className="text-sm text-tone-waiting">
      {lead !== undefined && <span className="font-medium">{`${lead} `}</span>}
      {text}
    </p>
  )
}

/**
 * What stands above the row while the forge merge is on offer, top to bottom: a refused
 * press or pick — a press GitHub refused as GitHub's own lines under its head — GitHub's reason it will not merge, then auto-merge — a refused switch, where
 * it stands, muted for sends spent and the waiting tone for a stop, and the method it will
 * merge by.
 */
const PullMergeAbove = ({
  said,
  pull,
  merging,
  methodPick,
  autoMerge,
}: {
  readonly said: string | undefined
  readonly pull: PullMerge | undefined
  readonly merging: PullMerging
  readonly methodPick: MergeMethodPick
  readonly autoMerge: AutoMergeOffer | undefined
}): ReactNode => {
  const notice = autoMergeNotice(autoMerge?.value)
  const on = autoMerging(autoMerge?.value)
  return (
    <>
      {merging.github === undefined ? (
        <Refused said={said} files={[]} />
      ) : (
        <div role="alert">
          <GitHubRefusal words={merging.github} head={merging.github.head} />
        </div>
      )}
      <Refused said={methodPick.said} files={[]} />
      <BlockedLine pull={pull} />
      {autoMerge !== undefined && <Refused said={autoMerge.setting.said} files={[]} />}
      {notice !== undefined && (
        <p className={`text-sm ${notice.waiting ? "text-tone-waiting" : "text-fg-muted"}`}>
          {notice.text}
        </p>
      )}
      {on && pull !== undefined && (
        <p className="text-sm text-fg-muted">
          {`Auto-merge will ${pullMergeWords(pull.method).verb} #${String(pull.number)} once GitHub allows it.`}
        </p>
      )}
    </>
  )
}

/**
 * What the merge press is called.
 *
 * The conflict wins over the destination, because it is the one that changes what
 * pressing it does: a merge that goes in puts the work there, and one that does not
 * sends the trak back to the composer for a resolution. Naming the branch as well
 * would be two facts competing for the same few words, and only one of them is news.
 * A phone says the verb alone.
 */
const mergeLabel = (
  destination: string | undefined,
  conflicts: boolean | undefined,
  phone: boolean,
): string =>
  conflicts === true
    ? phone
      ? "Resolve"
      : "Resolve merge conflicts"
    : phone
      ? "Merge"
      : destination === undefined
        ? "Merge it"
        : `Merge into ${destination}`

/**
 * The box's send, and its way out — at the box's own foot.
 *
 * **The body is composed here and nowhere else**, off the same list and sentence the box
 * draws. Blank is what turns the press off. **The way out is *Clear*, and only with
 * something ticked**: the box stays open whatever is typed, so with nothing ticked there is
 * nothing for a press to shut.
 */
const SendPress = ({
  changes,
  picked,
  onClear,
}: {
  readonly changes: Changes
  readonly picked: readonly Picked[]
  readonly onClear: () => void
}): ReactNode => {
  const body = reentryBody(picked, changes.what)
  return (
    <span className="flex gap-2">
      <Button
        variant="quiet"
        icon={MessageSquarePlus}
        busy={changes.isPending}
        disabled={changes.disabled || body === ""}
        onClick={() => {
          changes.send(body, pickedBase(picked))
        }}
      >
        {REENTRY_WORDS.send}
      </Button>
      {picked.length > 0 && (
        <Button variant="ghost" onClick={onClear}>
          Clear
        </Button>
      )}
    </span>
  )
}

/**
 * The archive's two homes, and the one confirmation both open. Loud, the press is the
 * trigger and the panel floats above the row, against its right edge where the press is —
 * the act is the panel's own press, and the trigger stays live while it is open. In the
 * `⋯`, the panel replaces the item inside the menu's own popover. `confirming` lives here
 * because it is the panel's whole state, and exactly one of the two homes is mounted.
 *
 * **On a phone both homes ask in a `ConfirmSheet`** instead: the press opens it, and the
 * `⋯`'s item shuts the popover as the sheet rises beside it — so there the menu's dismissal
 * leaves `confirming` alone.
 */
const ArchiveActs = ({
  promoted,
  archiving,
  scope,
  block,
  phone,
}: {
  readonly promoted: boolean
  readonly archiving: Archiving
  /** The panel's one line — `archiveScope`, true of this trak rather than a formula. */
  readonly scope: string
  readonly block: boolean
  readonly phone: boolean
}): ReactNode => {
  const [confirming, setConfirming] = useState(false)
  const ask = {
    heading: "Archive this trak?",
    press: "Archive",
    busy: archiving.isPending,
    disabled: archiving.disabled,
    said: archiving.said,
    onCancel: () => {
      setConfirming(false)
    },
    onConfirm: archiving.archive,
  }
  const panel = <Confirmation {...ask}>{scope}</Confirmation>
  const sheet = phone && confirming && <ConfirmSheet {...ask}>{scope}</ConfirmSheet>
  return promoted ? (
    <>
      {sheet}
      {confirming && !phone && (
        /* A dialog by role as well as by look: the trigger beside it and the press
           inside it both say Archive, and the role is what keeps the two apart for
           anything reading names rather than pixels.

           Escape is the container's, here as in `OverflowMenu` and `Lightbox` —
           `Confirmation` takes focus onto its own press and owns no key handler, so
           a panel whose wrapper has none is one Escape cannot shut. A plain handler
           on this node rather than a document listener, for the same reason those
           two give: it works exactly while focus is inside, which the panel's own
           focus-taking guarantees at the moment it matters. */
        <div
          role="dialog"
          aria-label="Archive this trak?"
          className="absolute bottom-full right-0 z-10 mb-1.5 w-fit rounded-surface border border-border bg-surface shadow-modal"
          onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
            if (event.key === "Escape") setConfirming(false)
          }}
        >
          {panel}
        </div>
      )}
      <Button
        variant="primary"
        icon={Archive}
        block={block}
        onClick={() => {
          setConfirming(true)
        }}
      >
        Archive
      </Button>
    </>
  ) : (
    <>
      {/* Up: the band is always on the pane's bottom edge, so below it is off screen. */}
      <OverflowMenu
        label="More endings"
        up
        onDismiss={() => {
          if (!phone) setConfirming(false)
        }}
      >
        {(shut) =>
          confirming && !phone ? (
            panel
          ) : (
            <MenuItem
              onClick={() => {
                setConfirming(true)
                if (phone) shut()
              }}
            >
              Archive this trak
            </MenuItem>
          )
        }
      </OverflowMenu>
      {sheet}
    </>
  )
}

/**
 * The desk's ending cell while a pull request is open: auto-merge's switch, the split press,
 * then the `⋯` holding Archive.
 */
const PullMergeActs = ({
  pull,
  merging,
  methodPick,
  archiving,
  scope,
  autoMerge,
}: {
  readonly pull: PullMerge
  readonly merging: PullMerging
  readonly methodPick: MergeMethodPick
  readonly archiving: Archiving
  readonly scope: string
  readonly autoMerge: AutoMergeOffer | undefined
}): ReactNode => (
  <span className="flex min-w-0 items-center gap-2">
    {autoMerge !== undefined && (
      <AutoMergePress
        on={autoMerging(autoMerge.value)}
        disabled={autoMerge.setting.disabled}
        onToggle={autoMerge.setting.set}
        block={false}
      />
    )}
    <MergeSplit pull={pull} merging={merging} methodPick={methodPick} block={false} phone={false} />
    <span className="shrink-0">
      <ArchiveActs
        promoted={false}
        archiving={archiving}
        scope={scope}
        block={false}
        phone={false}
      />
    </span>
  </span>
)

/**
 * The right-hand cell, drawn from `endingCell`. The ghost is `busy` and `disabled` so it
 * reads as a press that is not yet one, in the same place and at the same height as the
 * press it becomes.
 */
const Ending = ({
  cell,
  merge,
  pull,
  pullMerging,
  methodPick,
  destination,
  conflicts,
  archiving,
  scope,
  phone,
  autoMerge,
}: {
  readonly cell: EndingCell
  readonly merge: Merge
  readonly pull: PullMerge | undefined
  readonly pullMerging: PullMerging
  readonly methodPick: MergeMethodPick
  readonly destination: string | undefined
  readonly conflicts: boolean | undefined
  readonly archiving: Archiving
  readonly scope: string
  readonly phone: boolean
  readonly autoMerge: AutoMergeOffer | undefined
}): ReactNode => {
  switch (cell) {
    case "checking":
      return (
        <Button variant="ghost" busy disabled block={phone}>
          {phone ? "Checking…" : "Checking GitHub…"}
        </Button>
      )
    case "mergePull":
      // `endingCell` answers this only where `pullMergeOf` has an answer; `undefined` is the
      // moment the pane's answer is replaced, and draws what that moment is. On a phone the
      // cell is the split press alone, and `FinishedActs` places the switch and the `⋯`.
      if (pull === undefined) return <CheckingPress block={phone} />
      if (phone)
        return <MergeSplit pull={pull} merging={pullMerging} methodPick={methodPick} block phone />
      return (
        <PullMergeActs
          pull={pull}
          merging={pullMerging}
          methodPick={methodPick}
          archiving={archiving}
          scope={scope}
          autoMerge={autoMerge}
        />
      )
    case "merge":
      return (
        <Button
          icon={GitMerge}
          busy={merge.isPending}
          disabled={merge.disabled}
          block={phone}
          onClick={merge.merge}
        >
          {mergeLabel(destination, conflicts, phone)}
        </Button>
      )
    case "archive":
      return (
        <ArchiveActs promoted archiving={archiving} scope={scope} block={phone} phone={phone} />
      )
    case "menu":
      return (
        <ArchiveActs
          promoted={false}
          archiving={archiving}
          scope={scope}
          block={false}
          phone={phone}
        />
      )
    case "none":
      return null
  }
}

/**
 * A phone's band: the status lines, then Ask more and the ending sharing the first line, then
 * auto-merge's switch and the `⋯` on a second where the trak can take auto-merge. The `⋯`
 * joins the first line where it is the ending, or where there is no second line.
 */
const PhoneRows = ({
  above,
  ended,
  cell,
  doors,
  autoMerge,
  archiving,
  scope,
  changes,
  picked,
  onRemove,
}: {
  readonly above: ReactNode
  /** The ending cell as `Ending` draws it on a phone. */
  readonly ended: ReactNode
  readonly cell: EndingCell
  readonly doors: boolean
  /** Only while the pull request's merge is the ending: it is what draws the second line. */
  readonly autoMerge: AutoMergeOffer | undefined
  readonly archiving: Archiving
  readonly scope: string
  readonly changes: Changes
  readonly picked: readonly Picked[]
  readonly onRemove: (key: string) => void
}): ReactNode => {
  const more = (
    <span className="shrink-0">
      <ArchiveActs promoted={false} archiving={archiving} scope={scope} block={false} phone />
    </span>
  )
  return (
    <FinishedFoot>
      <div className="flex flex-col gap-3">
        {above}
        {/* Each press takes half the line, and the `⋯` only what it needs. `relative` is the
            loud Archive's confirmation's containing block. */}
        <div className="relative flex items-center gap-2">
          {doors && (
            <span className="flex min-w-0 flex-1">
              <AskMore changes={changes} picked={picked} onRemove={onRemove} />
            </span>
          )}
          {cell === "menu"
            ? more
            : cell !== "none" && <span className="flex min-w-0 flex-1">{ended}</span>}
          {cell === "mergePull" && autoMerge === undefined && more}
        </div>
        {autoMerge !== undefined && (
          <div className="flex items-center gap-2">
            <span className="flex min-w-0 flex-1">
              <AutoMergePress
                on={autoMerging(autoMerge.value)}
                disabled={autoMerge.setting.disabled}
                onToggle={autoMerge.setting.set}
                block
              />
            </span>
            {more}
          </div>
        )}
      </div>
    </FinishedFoot>
  )
}

/** What the row and the box are drawn from. */
interface FinishedActsProps {
  /** What the right-hand cell holds — `endingCell`, the one part of the row that changes. */
  readonly cell: EndingCell
  /** Whether the state takes more work — `changesOffered`. It draws the box, whatever has
   *  been ticked. */
  readonly doors: boolean
  /** Whether the branch is in — the forge says merged, or a wait found it landed. With
   *  `moved` and `waiting` it decides what Archive's panel says. */
  readonly merged: boolean
  readonly moved: boolean
  readonly waiting: boolean
  /** What stands where the presses would be, at a state that offers none. `endingWords`. */
  readonly instead: string | undefined
  /** What the merge button names, or `undefined` until the preview answers. */
  readonly destination: string | undefined
  /** Whether that merge would conflict — `undefined` until the preview answers. */
  readonly conflicts: boolean | undefined
  readonly merge: Merge
  /** The open pull request the forge merge press is drawn from — `pullMergeOf`. */
  readonly pull: PullMerge | undefined
  readonly pullMerging: PullMerging
  /** The method menu on the forge merge press — `useSetMergeMethod`. */
  readonly methodPick: MergeMethodPick
  /** Auto-merge's switch, drawn beside the forge merge press and nowhere else — `undefined`
   *  on a trak that cannot take it. */
  readonly autoMerge: AutoMergeOffer | undefined
  /** Whether the pane has already drawn the merge's refusal above the card — a child's
   *  dirty parent, on the plate that carries the press through it. */
  readonly refusedAbove: boolean
  readonly archiving: Archiving
  readonly changes: Changes
  /** What was ticked on the pull-request half above, listed in the box and sent with it. */
  readonly picked: readonly Picked[]
  readonly onRemove: (key: string) => void
  /** Removes every tick — the box's *Clear*. */
  readonly onClear: () => void
  /** Below the seam: Ask more and the ending share a line, the box opens in a sheet, and
   *  the short labels. */
  readonly phone: boolean
}

const FinishedActs = ({
  cell,
  doors,
  merged,
  moved,
  waiting,
  instead,
  merge,
  pullMerging,
  refusedAbove,
  changes,
  picked,
  onRemove,
  onClear,
  phone,
  // What only the ending cell reads — and `autoMerge`, which the line above the row reads too.
  ...ending
}: FinishedActsProps): ReactNode => {
  // Never an empty space where buttons were: a state with nothing on offer says so.
  if (cell === "none" && !doors)
    return instead === undefined ? null : (
      <FinishedFoot>
        <p className="text-sm text-fg-subtle">{instead}</p>
      </FinishedFoot>
    )

  const box = doors && (
    <>
      <ChangeRequest
        changes={changes}
        picked={picked}
        onRemove={onRemove}
        actions={<SendPress changes={changes} picked={picked} onClear={onClear} />}
      />
      <Refused said={changes.said} files={[]} />
    </>
  )

  const scope = archiveScope(merged, moved, waiting)
  const ended = (
    <Ending
      {...ending}
      cell={cell}
      merge={merge}
      pullMerging={pullMerging}
      scope={scope}
      phone={phone}
    />
  )

  const above = (
    <>
      {cell === "merge" && !refusedAbove && <Refused said={merge.said} files={merge.files} />}
      {cell === "mergePull" && (
        <PullMergeAbove
          said={pullMerging.said}
          pull={ending.pull}
          merging={pullMerging}
          methodPick={ending.methodPick}
          autoMerge={ending.autoMerge}
        />
      )}
    </>
  )

  if (phone)
    return (
      <PhoneRows
        above={above}
        ended={ended}
        cell={cell}
        doors={doors}
        autoMerge={cell === "mergePull" ? ending.autoMerge : undefined}
        archiving={ending.archiving}
        scope={scope}
        changes={changes}
        picked={picked}
        onRemove={onRemove}
      />
    )

  return (
    <FinishedFoot>
      <div className="flex flex-col gap-3">
        {box}
        {above}
        {/* The ending holds the right edge. `relative` is the loud Archive's confirmation's
            containing block. */}
        {cell !== "none" && (
          <div className="relative flex items-center justify-end">
            <span className="flex min-w-0 justify-end">{ended}</span>
          </div>
        )}
      </div>
    </FinishedFoot>
  )
}

export default FinishedActs
