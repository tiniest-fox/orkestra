/**
 * The drawer's top band: what this trak is, and the way out — `components/ScreenHeader`
 * filled for a trak.
 *
 * **Not where it stands.** No state phrase is drawn here, and nothing may put one back:
 * every surface under this band says the same fact in more detail — the ending row's
 * caption, the engine-work block, the gate cards, the failure notice — and a chip here
 * was the same words a hand's width above them. **The one exception is `standing`**: a trak
 * opened before the engine answers has nothing under this band to say it, so the words stand
 * after the id until the trak's detail arrives.
 *
 * **`name` is the plan's title, and the request only until there is one** — the caller
 * chooses between them, because the two differ in what they are for rather than in
 * shape. The request itself is not lost by that: `RequestView`, further down, shows it
 * word for word under a heading that says so.
 *
 * **The one band that is on screen at every altitude**, which is what makes it the right
 * place for a press about the whole trak rather than about a position. Whether a control
 * exists is `controls.ts` reading `state`, and a press that spends belongs to the page that
 * holds the hook. Placement is all this owns: the ending's `⋯` on the title row, the
 * faces and Share left of it, and the run-mode picker, the openers and the side panel's
 * opener in the actions row — the opener `ScreenHeader`'s `last`, so it stays the row's end
 * when the faces and Share join the folded row.
 *
 * **The metadata row is the id, whose trak it is, and the goal the trak belongs to**, and
 * nothing else once the trak has loaded. Whose it is — the owner's face and `@maya’s` — is drawn only for a viewer who
 * is somebody else, and names the owner rather than the viewer's role: the role is the chip's
 * to say, beside the faces. The model and effort the step runs on is not here: it sits under
 * the chat box at the head of the spend row, beside the field it governs —
 * `chat-bar/TrakChatBar`. A trak id is three words a person types into `ork resume`, so it
 * keeps its width, and the goal's title and the owner's login are what truncate.
 *
 * **Beside the side panel it is the same two rows**: the 440px column takes the title row
 * and the actions row as they are, with no form of its own.
 */

import type { ReactNode } from "react"
import Avatar from "../../components/Avatar"
import ScreenHeader from "../../components/ScreenHeader"
import { toneInk } from "../../format/tone"
import type { TrakLabel } from "../../format/trakLabel"
import type { StartSaid } from "../../hooks/useEarlyPage"

/** Whose trak it is, in the metadata row's run but in body type: it names a person, not an id. */
const Whose = ({ owner }: { readonly owner: string }): ReactNode => (
  <span className="flex min-w-0 items-center gap-1.5 font-sans text-sm text-fg-muted">
    <Avatar who={owner} size="sm" />
    <span className="truncate">
      <span className="text-fg">@{owner}</span>’s
    </span>
  </span>
)

const TrakHeader = ({
  name,
  id,
  standing,
  owner,
  goal,
  menu,
  share,
  actions,
  panel,
  back,
  start,
}: {
  /** The name, or a placeholder for one not known yet. */
  readonly name: ReactNode
  readonly id: string
  /** Where the trak stands, only until its detail arrives; `undefined` on a loaded trak. */
  readonly standing?: TrakLabel | undefined
  /** The owner's login where the viewer is somebody else, or `undefined` for the owner. */
  readonly owner: string | undefined
  /** The link to the goal that opened this trak, or nothing where none did. */
  readonly goal: ReactNode
  /** The trak's ending `⋯`, or nothing where the state offers none. */
  readonly menu: ReactNode
  /** The faces and the owner's Share press — `ScreenHeader`'s `action` — or `undefined`. */
  readonly share: ReactNode
  /** The actions row but its last press, or `undefined` where nothing is drawn in it. */
  readonly actions: ReactNode
  /** The side panel's opener, the actions row's last press, or `undefined`. */
  readonly panel: ReactNode
  /** Below the breakpoint — `ScreenHeader`'s way out. */
  readonly back: boolean
  /** What to say of the project's start — `useDrawerStart`. */
  readonly start: StartSaid | undefined
}): ReactNode => (
  <ScreenHeader
    title={name}
    meta={[
      id,
      ...(standing?.label === undefined
        ? []
        : [
            <span
              key="standing"
              className={`min-w-0 truncate font-sans text-sm ${toneInk[standing.tone]}`}
            >
              {standing.label}
            </span>,
          ]),
      ...(owner === undefined ? [] : [<Whose key="owner" owner={owner} />]),
      ...(goal === undefined ? [] : [goal]),
    ]}
    phone={back}
    menu={menu}
    action={share}
    actions={actions}
    last={panel}
    start={start}
  />
)

export default TrakHeader
