{{! What people said to the steps since the composer last answered — `dialogueSince`:
    each step a person talked with, the person's words, the questions the step asked
    beside the answers given, and the step's prose replies. Words only: what the steps
    did reaches the composer as the documents they filed.

    An agreement a person reached with a step is theirs to hold the plan to, as much as
    the request is — which is the whole reason this is here. Renders as nothing where
    nobody talked with a step. }}
{{#hasTalked}}
## What was said to the steps

Since you last answered, a person talked with these steps. What they agreed there is
the person's say on the work, as much as the request is.

{{#talked}}
### `{{talkedStep}}`

{{#talkedLines}}
{{#byPerson}}**The person:**{{/byPerson}}{{^byPerson}}**The step:**{{/byPerson}} {{line}}

{{/talkedLines}}
{{/talked}}
{{/hasTalked}}
