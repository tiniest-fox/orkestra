/**
 * The page's side of the system clipboard — the one file in `client/` that writes to it
 * through a fallback, the way `launcher.ts` is the one that reads `window.orkestra`.
 *
 * **`navigator.clipboard` is absent on an insecure origin and refused in some iOS
 * webviews**, and an engine reached over a tunnel or a LAN address is both. So a write it
 * cannot make goes through a hidden `textarea` and `document.execCommand("copy")`, which
 * those pages still honor; where that also fails, the answer is `false`, never a guess.
 */

/** Whether `text` reached the clipboard. */
export const writeClipboard = async (text: string): Promise<boolean> => {
  // Read inside the promise: `navigator.clipboard` is typed as always present and is not,
  // so on a page without it the read throws there and lands on the fallback.
  const wrote = await Promise.resolve()
    .then(async () => navigator.clipboard.writeText(text))
    .then(
      () => true,
      () => false,
    )
  return wrote || copyThroughTextarea(text)
}

const copyThroughTextarea = (text: string): boolean => {
  const area = document.createElement("textarea")
  area.value = text
  // `readonly` keeps a phone's keyboard down while the text is selected; 16px stops iOS
  // zooming onto the field. Invisible rather than `display: none`, which cannot hold a selection.
  area.setAttribute("readonly", "")
  area.style.position = "fixed"
  area.style.top = "0"
  area.style.left = "0"
  area.style.opacity = "0"
  area.style.fontSize = "16px"
  // Selecting the field takes focus from the press, and a keyboard user must land back on it.
  const focused = document.activeElement
  document.body.append(area)
  area.select()
  area.setSelectionRange(0, text.length)
  try {
    // oxlint-disable-next-line typescript/no-deprecated -- the fallback is for the pages the replacement API refuses
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    area.remove()
    if (focused instanceof HTMLElement) focused.focus()
  }
}
