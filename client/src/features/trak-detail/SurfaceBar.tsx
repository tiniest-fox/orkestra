/**
 * The phone's four surfaces, as one bar of equal tabs: Orchestrator, Step, Trak, Changes.
 *
 * The desk's `StepBar` is a navigator doing two jobs — the wide segment names the
 * position, the tabs name the trak's surfaces. On the phone the strip and the directive
 * block under the Step tab have the first job, so this bar has only the second, and the
 * step level becomes an ordinary tab in the same order the desk draws it: the
 * orchestrator's thread first, where a trak opens, then the step.
 *
 * `max-sm:h-11` on `TabBar` is what gives these tabs the touch floor.
 *
 * **Words alone, no glyphs.** Four equal tabs at 375px are about 94px each, and
 * `Orchestrator`, or `Changes` with a three-digit count, fills that by itself: with a glyph
 * beside every word the glyphs were squeezed to slivers and the count ran past the bar's
 * edge. The words are what a reader picks by, so the glyphs are what gives way.
 */

import type { ReactNode } from "react"
import type { Level } from "../../components/StepBar"
import Tab from "../../components/Tab"
import TabBar from "../../components/TabBar"

const SURFACES = [
  { key: "compose", label: "Orchestrator" },
  { key: "step", label: "Step" },
  { key: "trak", label: "Trak" },
  { key: "changes", label: "Changes" },
] as const

const SurfaceBar = ({
  level,
  onLevel,
  changed,
}: {
  readonly level: Level
  readonly onLevel: (to: Level) => void
  /** How many files the checkout has changed and not committed, for the Changes tab. */
  readonly changed: number | undefined
}): ReactNode => (
  <TabBar label="Trak surfaces">
    {SURFACES.map(({ key, label }) => (
      <Tab
        key={key}
        label={label}
        icon={undefined}
        grow
        current={level === key}
        count={key === "changes" ? changed : undefined}
        onClick={() => {
          onLevel(key)
        }}
      />
    ))}
  </TabBar>
)

export default SurfaceBar
