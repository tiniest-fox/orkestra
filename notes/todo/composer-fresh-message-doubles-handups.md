# A chat to a composer with no session shows its hand-ups and notes twice

`buildComposerPrompt` renders a `Message` on a fresh session as the full composer body
followed by `composer-message`. Both render what children handed up, and the full body
renders the notes a person left ahead, so any that are pending appear twice in the prompt.
Today only a composer stopped before its first turn spawned reaches this path, and such a
trak has no children and no plan to leave notes on.

**Trigger:** a fresh-session `Message` reaches a trak that has children or notes. Settled
when that path renders the hand-ups and notes once.
