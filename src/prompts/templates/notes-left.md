{{! The notes a person left for the composer on steps of the plan, still pending —
    `Trak.notes`. Each means "when the work reaches this step, plan the rest again with
    this", and any composer turn that lands a plan before then spends every one of them,
    so every composer body includes this, as it includes handed-up.md, and for the same
    reason: a body that left it out would spend notes nobody read. A note that fired
    is not here — it is the reason the turn was asked, in reconsult-why.md.

    Renders as nothing on most turns. Three closing sentences, one per kind of body, for
    handed-up.md's reasons: `notesBesideIntent` is the full prompt and the reconsulted
    resume, `notesAfterMessage` the chat body, whose bareness this restates in words, and
    `notesInConversation` a conversation turn, which spends a note only through a plan it
    proposes beside the running step. The rest are framed resumes. }}
{{#hasNotes}}
## Notes the person left ahead

The person left these notes for you on steps of the plan, each meaning: when the work
reaches this step, plan the rest again with this in mind. In their own words:

{{#notes}}
- On `{{noteAt}}`: {{noteText}}
{{/notes}}

{{#notesInConversation}}
A plan you propose beside the running step spends every note on a step after it, so take
those into it. A note on the running step stays until that step is done.
{{/notesInConversation}}
{{^notesInConversation}}
You are being asked before the work reached those steps, so the next plan you file spends
them: they are not left for later. Take each into it — the step a note was left on may
still belong in the plan, and the note may say what should come after it.
{{/notesInConversation}}
{{#notesAfterMessage}}
The words above this heading are a person's, waiting to read what you say back: answer
them as you would have, and say what you make of these notes where they bear on the
answer.
{{/notesAfterMessage}}

{{/hasNotes}}
