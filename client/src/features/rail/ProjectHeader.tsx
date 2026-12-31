import type { ReactNode } from "react"
import { Settings } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import Mark from "../../components/Mark"
import PhoneHeader from "../../components/PhoneHeader"
import PhoneSearch from "../../components/PhoneSearch"
import type { RailProjectDto } from "../../api/types"
import { useSaid } from "../../hooks/useEarlyPage"
import CloneRing from "./CloneRing"
import ProjectPicture from "./ProjectPicture"
import WaitingStack from "./WaitingStack"
import { standOf, tileLabel } from "./tile"

/**
 * A host's header on a phone: the picker on the left, the other projects waiting on the
 * person, and the frame's search on the right, over the frame, whose own bar stands down.
 *
 * The left side is the open project's picture, greyed in its ring while it clones; the
 * icon and name of a pane of the host's own while one is open, the settings gear where the host
 * gives no icon; the mark and *Projects* before anything is chosen. Every one of them is the
 * press that opens the sheet.
 *
 * Search asks the open project's frame to open its palette, so it is disabled wherever
 * no frame is there to ask, and while the waiting screen covers it — `PhoneSearch` says
 * why it stays drawn.
 *
 * **While a project starts under its own page, this header says so** — the word beside the name
 * and the line along the lower edge, over every screen of the frame, whose own bar and trak
 * header say neither. It reads the rail's own answer (`standOf`), not the frame's.
 *
 * **It is the same header over every screen of the frame** — the list, a trak, a goal, a
 * new trak — so it takes no word from the frame about which one is open. A header that
 * shifts when a trak opens reads as a different page.
 */
const ProjectHeader = ({
  project,
  title,
  icon: Icon = Settings,
  projects,
  search,
  onOpen,
}: {
  readonly project: RailProjectDto | undefined
  /** The name of the host's own pane open in a project's place, or `undefined` for none. */
  readonly title: string | undefined
  /** The icon drawn for that pane, the settings gear when `undefined`; ignored without a `title`. */
  readonly icon: LucideIcon | undefined
  readonly projects: readonly RailProjectDto[]
  /** Open the frame's palette; absent where there is no frame to ask. */
  readonly search: (() => void) | undefined
  readonly onOpen: () => void
}): ReactNode => (
  <PhoneHeader
    label="Projects"
    subject={
      title !== undefined ? (
        <span className="flex size-full items-center justify-center bg-surface-2 text-fg-muted">
          <Icon size={16} aria-hidden />
        </span>
      ) : project === undefined ? (
        <Mark size={28} />
      ) : project.progress === undefined ? (
        <ProjectPicture project={project} />
      ) : (
        <CloneRing progress={project.progress}>
          <ProjectPicture project={project} />
        </CloneRing>
      )
    }
    name={title ?? project?.name ?? "Projects"}
    pick={{
      label:
        title !== undefined
          ? `${title} — switch project`
          : project === undefined
            ? "Choose a project"
            : `${tileLabel(project)} — switch project`,
      onPick: onOpen,
    }}
    start={useSaid(standOf(project), project?.path)}
    waiting={
      <WaitingStack
        projects={projects.filter((other) => other.path !== project?.path)}
        onOpen={onOpen}
      />
    }
    end={<PhoneSearch onSearch={search} />}
  />
)

export default ProjectHeader
