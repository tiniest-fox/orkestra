/**
 * The phone's five surfaces, as one bar of equal tabs: Agent, Compose, Map, Trak, Changes.
 *
 * The desk's `StepBar` is a navigator doing two jobs — the wide segment names the
 * position, the four tabs name the trak's surfaces. On the phone the strip and the
 * directive block under the Agent tab have the first job, so this bar has only the
 * second, and the step level becomes an ordinary tab beside the other four.
 *
 * **It is called `Agent`, not `Step`** — the truer word, and `StepBar`'s own docstring
 * says so: the step level is the agent's own turns, read against four surfaces of the
 * whole trak. The desktop bar still says `Step` by carrying no label at all; whether it
 * should follow is an open question the phone rounds left open, and this file does not
 * decide it.
 *
 * `max-sm:h-11` on `TabBar` is what gives these tabs the touch floor.
 *
 * **Words alone, no glyphs.** Five equal tabs at 375px are 75px each, and `Changes` with a
 * three-digit count fills that by itself: with a glyph beside every word, the glyphs were
 * squeezed to slivers and the count ran past the bar's edge. The words are what a reader
 * picks by, so the glyphs are what gives way.
 */

import type { ReactNode } from "react"
import type { Level } from "../../components/StepBar"
import Tab from "../../components/Tab"
import TabBar from "../../components/TabBar"

const SURFACES = [
  { key: "step", label: "Agent" },
  { key: "compose", label: "Compose" },
  { key: "map", label: "Map" },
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
