/**
 * The empty trak: the one door to a new one.
 *
 * **One question and one field.** What is typed goes to the orchestrator, which answers a
 * question, talks a request through or proposes a plan — so a quick question and a piece of
 * work start from the same place. A leading `@name` starts the trak with that agent as its
 * first step instead, and drops the person into it; `mention.ts` says what counts as one, and
 * `MentionList` offers the names while one is being typed. Once a trak has started, `@` is
 * plain text to the orchestrator: this is the only screen that reads it.
 *
 * **No tab bar and no rail.** Nothing exists yet to navigate, so the screen is the header,
 * then the question, the field, how much of the trak to stand at, auto-merge, and starters,
 * centered in the pane. The detail drawer grows its bands around the trak as it arrives.
 *
 * **A route, not a piece of local state.** The drawer is already URL-addressable, so
 * close and back work for free and a page test can mount it under a memory history.
 *
 * Submitting spends money — `useCreateTrak` carries the rules that come with that. On
 * `202` the id arrives and this navigates to the real drawer, which the stream fills in.
 *
 * **A host may block the CLI a choice runs on** (`useStartDoors`). A blocked agent is turned
 * off in the picker; where what the field would start is blocked — the orchestrator on a
 * blocked default included — the host's answer stands over the field and the send is shut.
 * The field itself stays, because `@` and an agent on another CLI may still start one.
 * Arriving with every choice blocked sends the person back to the list.
 *
 * **On a phone, the keyboard takes the bottom of the screen, and the field and its controls
 * stay above it** (`useKeyboardFit`). The drawer shrinks to what is visible above the keys,
 * and the field, the run mode and auto-merge are scrolled into that box together — the
 * browser's own pan stops at the field and leaves the controls under it behind the keys.
 */

import type { ReactNode } from "react"
import { useState } from "react"
import { useNavigate, useRouterState } from "@tanstack/react-router"
import ChatBar from "../../components/ChatBar"
import StartBlockNote from "../../components/StartBlockNote"
import Drawer from "../../components/Drawer"
import ScreenHeader from "../../components/ScreenHeader"
import AutoMergeSwitch from "./AutoMergeSwitch"
import MentionList from "./MentionList"
import ModePicker from "./ModePicker"
import StartError from "./StartError"
import Starters from "./Starters"
import { mentionOffers, opening } from "./mention"
import { useAgents } from "../../hooks/useAgents"
import { useAttachments } from "../../hooks/useAttachments"
import { usePhone } from "../../hooks/usePhone"
import { useStartDoors, useTurnBack } from "../../hooks/useStartDoors"
import { useCreateTrak } from "./useCreateTrak"
import { useAutoMerge } from "./useAutoMerge"
import { useKeyboardFit } from "./useKeyboardFit"
import { useRunMode } from "./useRunMode"

const PLACEHOLDER = "Ask a question, describe a change, or @ an agent…"

const NewTrakPage = (): ReactNode => {
  const navigate = useNavigate()
  const phone = usePhone()
  const { fit, keep } = useKeyboardFit(phone)
  // A description another screen wrote ahead of the person — the git bar's request for a
  // merge. Laid into the field during render, once per hand-over rather than in an
  // effect, because the page may already be open when one arrives; the person's own
  // typing after it is theirs.
  const handed = useRouterState({ select: (s) => s.location.state.description })
  const [taken, setTaken] = useState(handed)
  const [text, setText] = useState(handed ?? "")
  if (handed !== taken) {
    setTaken(handed)
    if (handed !== undefined) setText(handed)
  }
  /** Not page state: the last one picked is what the field opens on. See `useRunMode`. */
  const { mode, pick } = useRunMode()
  const { on: autoMerge, pick: pickAutoMerge } = useAutoMerge()
  const agents = useAgents().data ?? []
  const doors = useStartDoors()
  useTurnBack(doors.trak)
  // The model a choice runs on: the orchestrator's is the project default.
  const modelOf = (name: string | undefined): string | undefined =>
    name === undefined ? doors.fallback : agents.find((a) => a.name === name)?.model
  const blockOf = (name: string | undefined): ReturnType<typeof doors.blockOf> => {
    const model = modelOf(name)
    return model === undefined ? undefined : doors.blockOf(model)
  }
  const { agent, description } = opening(text, agents)
  const offers = mentionOffers(text, agents)
  const block = blockOf(agent)
  const started = useCreateTrak((id) => {
    void navigate({ to: "/traks/$id", params: { id } })
  })
  // One addressee, so one scope. A 202 navigates away, which is what empties the box.
  const attached = useAttachments("new-trak")

  // Blank is refused here rather than by the engine: there is nothing to answer, and a
  // round trip to be told so spends nothing and says nothing. An `@agent` with no request
  // after it is blank too — a turn with nothing in it. So is a name still being typed: while
  // the picker is open the text is a question about which agent, and Enter on `@inv` would
  // otherwise start a paid orchestrator turn on those four characters.
  const idle = !(started.disabled || attached.uploading)
  const ready = block === undefined && offers === undefined && description !== "" && idle
  const send = (): void => {
    if (ready)
      started.start({
        description,
        agent,
        mode,
        autoMerge,
        attachments: attached.ids,
      })
  }

  return (
    <Drawer label="New Trak" fit={fit}>
      <ScreenHeader title="New Trak" meta={["not started"]} phone={phone} />

      {/* The pane is the last thing above the home indicator, so it pays the inset — and
          with the keyboard up the keys cover the indicator, so there is none to pay. */}
      <div
        className={`min-h-0 flex-1 overflow-y-auto bg-canvas ${fit === undefined ? "pb-safe-b" : ""}`}
      >
        {/* `min-h-full` and `justify-center`, so the question sits in the middle of the
            pane and the column still scrolls as one when a phone's keyboard leaves less
            room than it needs. Every band below carries its own `px-4`, as it does in the
            drawer's footer. */}
        <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center py-8">
          <h2 className="px-4 pb-5 text-center text-display font-medium text-fg">
            What are we working on?
          </h2>

          <StartError error={started.error} />

          {block !== undefined && (
            <div role="status" className="px-4 pb-3">
              <StartBlockNote block={block} />
            </div>
          )}
          <div ref={keep} className="flex flex-col">
            <ChatBar
              id="new-trak-description"
              label="What are we working on?"
              value={text}
              onChange={setText}
              onSend={send}
              placeholder={PLACEHOLDER}
              rows={3}
              autoFocus
              busy={started.isPending}
              disabled={started.disabled}
              sendDisabled={!ready}
              attach={attached}
              above={
                offers === undefined ? undefined : (
                  <MentionList
                    offers={offers}
                    onPick={(name) => {
                      setText(`@${name} `)
                    }}
                    blocked={(a) => blockOf(a.name) !== undefined}
                  />
                )
              }
              /* The send is icon-only, so this reaches an `aria-label` and no pixels —
               and it is the only place the choice is spoken besides the `@` itself. */
              sendLabel={agent === undefined ? "Start trak" : `Start ${agent}`}
            />

            <ModePicker picked={mode} onPick={pick} />
            <AutoMergeSwitch on={autoMerge} onToggle={pickAutoMerge} />
          </div>

          <Starters onStart={setText} />
        </div>
      </div>
    </Drawer>
  )
}

export default NewTrakPage
