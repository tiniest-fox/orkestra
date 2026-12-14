# The composer's side conversation is engine code no client reaches

The client sends `compose` only from the "What next?" box at rest. A chat bar on a step,
the composer's own step included, sends `chat`. So the branch of `composeAct` in
`src/app/routes/actions.ts` that keeps a message for a conversation turn beside a running
trak — `holdComposerMessage` in `src/app/composer-drives.ts` — has no caller on screen.
The mid-step plans and hand-offs only that turn proposes (`propose_plan` and
`propose_hand_off` in `src/app/composer-tools.ts`) have nothing that draws them either: a
mid-step plan left waiting from an older log holds its step with no press to approve it.

**Trigger:** no client sends `compose` short of rest — true from this change on — and
somebody next touches `composeAct`, the composer's tools or `dialogue.ts`. Settled by
removing the side path and its tools, or by a person deciding the conversation comes back
on screen somewhere, which would put it in a client again.
