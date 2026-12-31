/**
 * The drawer over the list. While the project's engine starts, an address the handed lists
 * cannot answer — a goal, a new goal or a new trak — draws the loading state with a way back,
 * and its page mounts once the engine is ready. A trak's address is the trak page's own.
 *
 * On a desk the app bar still says the project is starting, since only an open trak takes
 * those words from it, so this header does not repeat them.
 */

import type { ReactNode } from "react"
import { Outlet, useRouterState } from "@tanstack/react-router"
import Drawer from "../../components/Drawer"
import EmptyState from "../../components/EmptyState"
import ScreenHeader from "../../components/ScreenHeader"
import StartFailedPanel from "../../components/StartFailedPanel"
import TitleGhost from "../../components/TitleGhost"
import { useDrawerStart } from "../../hooks/useDrawerStart"
import { useEarlyPage } from "../../hooks/useEarlyPage"
import { useOpenTrak } from "../../hooks/useHostFrame"
import { usePhone } from "../../hooks/usePhone"

const labelOf = (path: string): string =>
  path === "/traks/new" ? "New Trak" : path === "/goals/new" ? "New Goal" : "Goal"

const EarlyOutlet = (): ReactNode => {
  const early = useEarlyPage()
  const trak = useOpenTrak()
  const path = useRouterState({ select: (s) => s.location.pathname })
  const phone = usePhone()
  const { underBar } = useDrawerStart()
  if (early === undefined || early.stand === "ready" || trak !== undefined || path === "/")
    return <Outlet />
  const label = labelOf(path)
  return (
    <Drawer label={label} underBar={underBar}>
      <ScreenHeader title={<TitleGhost label={label} />} meta={["—"]} phone={phone} />
      <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
        <EmptyState loading />
      </div>
      {early.stand === "failed" && (
        <div className="shrink-0 bg-canvas px-4 pt-2 pb-foot">
          <StartFailedPanel
            name={early.name}
            reason={early.failure?.reason}
            output={early.failure?.output}
          />
        </div>
      )}
    </Drawer>
  )
}

export default EarlyOutlet
