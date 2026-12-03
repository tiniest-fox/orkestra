/**
 * Who is in a trak or goal, and — for its owner, on the root — the controls that change
 * it: a search field over the org's members, the people in it with the owner marked
 * *Owner · pays*, then the members who could be let in. Each person has one Watch · Ask ·
 * Drive group and a remove ×.
 *
 * **Everyone else reads the same list with no controls**, and a sentence saying only the
 * owner changes it. So does the owner on an item under a root, which takes the root's
 * people: the share routes refuse anything but the root, so the list says where to go.
 *
 * The body of both the desk's popover and the phone's sheet — `SharePopover` and the
 * page's `Sheet` — so the two cannot disagree about who is in. *Pays* because every turn
 * runs on the credential of the person who started the item, whoever pressed.
 */

import type { ReactNode } from "react"
import { useState } from "react"
import { Search, X } from "lucide-react"
import type { PersonDto, ShareToDto, SharedPersonDto, TrakAccessDto } from "../api/types"
import { matching, ownerOf } from "../format/sharing"
import Avatar from "./Avatar"
import LevelSegments from "./LevelSegments"

/** What the owner's presses reach: a share, its pending flag, and why the last was refused. */
export interface ShareActs {
  readonly share: (request: { readonly user: string; readonly to: ShareToDto }) => void
  readonly isPending: boolean
  readonly said: string | undefined
}

const LEVEL_WORD: Readonly<Record<SharedPersonDto["level"], string>> = {
  owner: "Owner · pays",
  drive: "Drive",
  ask: "Ask",
  watch: "Watch",
}

const Heading = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <h3 className="mt-3 mb-1.5 font-mono text-2xs uppercase tracking-wider text-fg-subtle">
    {children}
  </h3>
)

const Who = ({ person }: { readonly person: PersonDto }): ReactNode => (
  <span className="flex min-w-0 flex-1 items-center gap-2.5">
    <Avatar who={person.login} size="lg" />
    <span className="flex min-w-0 flex-col">
      <span className="truncate text-base text-fg">{person.name}</span>
      <span className="truncate font-mono text-2xs text-fg-subtle">@{person.login}</span>
    </span>
  </span>
)

/** One person's row: who, and on the owner's list their level and ×, or the level in words. */
const PersonRow = ({
  person,
  level,
  acts,
}: {
  readonly person: PersonDto
  /** Their level; `undefined` for a member not yet in. */
  readonly level: SharedPersonDto["level"] | undefined
  readonly acts: ShareActs | undefined
}): ReactNode => {
  const grant = level === "owner" ? undefined : level
  const editable = acts !== undefined && level !== "owner"
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-3 py-2.5 last:border-b-0">
      <Who person={person} />
      {editable ? (
        <>
          <span className="flex items-center gap-2 max-sm:order-last max-sm:w-full">
            <LevelSegments
              who={person.name}
              level={grant}
              disabled={acts.isPending}
              onPick={(to) => {
                acts.share({ user: person.user, to })
              }}
            />
          </span>
          {level !== undefined && (
            <button
              type="button"
              aria-label={`Remove ${person.name}`}
              disabled={acts.isPending}
              onClick={() => {
                acts.share({ user: person.user, to: "none" })
              }}
              className="flex size-7 shrink-0 items-center justify-center rounded-control text-fg-muted hover:bg-hover-bare disabled:opacity-45 max-sm:size-11"
            >
              <X aria-hidden size={15} />
            </button>
          )}
        </>
      ) : (
        level !== undefined && (
          <span className="shrink-0 font-mono text-2xs uppercase tracking-wider text-fg-subtle">
            {LEVEL_WORD[level]}
          </span>
        )
      )}
    </li>
  )
}

/** Why the list has no controls, for a reader who cannot change it. */
const readOnlyNote = (access: TrakAccessDto, kind: "trak" | "goal"): string => {
  if (access.root !== undefined) {
    return "trak" in access.root
      ? `This ${kind} takes its people from its root trak. Share that trak to change who is in.`
      : `This ${kind} takes its people from its goal. Share that goal to change who is in.`
  }
  const owner = ownerOf(access)
  return owner === undefined
    ? "Only the owner changes who is in."
    : `Only @${owner.login} changes who is in.`
}

const SharePanel = ({
  access,
  kind,
  acts,
  onClose,
}: {
  readonly access: TrakAccessDto
  readonly kind: "trak" | "goal"
  /** The owner's presses on a root; `undefined` draws the list read-only. */
  readonly acts: ShareActs | undefined
  readonly onClose: () => void
}): ReactNode => {
  const [typed, setTyped] = useState("")
  const editing = acts !== undefined
  const inIt = new Set(access.people.map((p) => p.user))
  const others = matching(
    access.members.filter((m) => !inIt.has(m.user)),
    typed,
  )
  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-fg">
          {editing ? `Share this ${kind}` : `Who is in this ${kind}`}
        </h2>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="flex size-8 items-center justify-center rounded-control text-fg-muted hover:bg-hover-bare max-sm:size-11"
        >
          <X aria-hidden size={16} />
        </button>
      </div>
      {editing && (
        <label className="mt-3 flex items-center gap-2 rounded-control border border-border bg-surface-2 px-3 py-2 text-fg-subtle max-sm:min-h-11">
          <Search aria-hidden size={14} />
          <input
            type="search"
            value={typed}
            placeholder="Find someone"
            aria-label="Find someone"
            onChange={(event) => {
              setTyped(event.target.value)
            }}
            className="min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-fg-subtle"
          />
        </label>
      )}
      <Heading>
        In this {kind} · {String(access.people.length)}
      </Heading>
      <ul className="rounded-surface border border-border bg-surface">
        {access.people.map((person) => (
          <PersonRow key={person.user} person={person} level={person.level} acts={acts} />
        ))}
      </ul>
      {editing && others.length > 0 && (
        <>
          <Heading>Others you can let in</Heading>
          <ul className="rounded-surface border border-border bg-surface">
            {others.map((person) => (
              <PersonRow key={person.user} person={person} level={undefined} acts={acts} />
            ))}
          </ul>
        </>
      )}
      {!editing && <p className="mt-3 text-sm text-fg-muted">{readOnlyNote(access, kind)}</p>}
      {acts?.said !== undefined && (
        <p role="alert" className="mt-3 text-sm text-tone-bad">
          {acts.said}
        </p>
      )}
    </div>
  )
}

export default SharePanel
