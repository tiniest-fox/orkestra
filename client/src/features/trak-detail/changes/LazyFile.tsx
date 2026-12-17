/**
 * A file the slice sent without its lines: the same card, drawn from its `+/−`, which asks
 * for its own patch once it is open and near the screen.
 *
 * Two files arrive that way. A `generated` one — `.gitattributes` marks it
 * `linguist-generated` — is a path the project says nobody reads, so a design study or a
 * proof of thousands of lines is not carried on every read; it arrives folded and asks
 * when opened. A `deferred` one is any file past the summary's first screen, left out so the
 * tab can draw sooner; it arrives open and asks as the reader scrolls toward it, so its card
 * grows below the view rather than under the reader.
 */

import type { ComponentProps, ReactNode } from "react"
import ChangeFile from "./ChangeFile"
import { useChangedFile } from "./useChanges"

const LazyFile = ({
  trak,
  slice,
  file,
  folded,
  near,
  ...card
}: Omit<ComponentProps<typeof ChangeFile>, "note"> & {
  readonly trak: string
  /** The slice the card belongs to, which is the slice its patch is read from. */
  readonly slice: string
}): ReactNode => {
  const opened = useChangedFile(trak, slice, file.path, !folded && near)
  return (
    <ChangeFile
      {...card}
      file={opened.file ?? file}
      folded={folded}
      near={near}
      {...(opened.file === undefined
        ? { note: opened.isError ? "Could not read this file's changes." : "Reading its changes…" }
        : {})}
    />
  )
}

export default LazyFile
