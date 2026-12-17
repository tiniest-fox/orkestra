/**
 * One file's card in either layout of the diff: `LazyFile` where the slice sent the file
 * without its lines, so the card asks for them itself, and `ChangeFile` where it sent them.
 * Held once so the desk's list and the phone's stack cannot choose differently.
 */

import type { ComponentProps, ReactNode } from "react"
import ChangeFile from "./ChangeFile"
import { sentWithoutLines } from "./changes"
import LazyFile from "./LazyFile"

const FileCard = ({ trak, slice, ...card }: ComponentProps<typeof LazyFile>): ReactNode =>
  sentWithoutLines(card.file) ? (
    <LazyFile trak={trak} slice={slice} {...card} />
  ) : (
    <ChangeFile {...card} />
  )

export default FileCard
