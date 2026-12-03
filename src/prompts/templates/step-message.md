{{! Resuming a step because a human typed something. The agent already holds the
    full context, so this carries only what is new — and here that is the whole
    file: the message, as written, with nothing around it.

    Nothing around it in both senses. Telling the agent what to make of what it
    was just told is second-guessing the human who said it, and the words that
    would do it ("respond to it", "produce the new version") already presume an
    answer. And the bare message is now the SIGNAL: system/contract.md says that a
    prompt which is nothing but someone's words is a person waiting to read a
    reply, which is what every other body's heading says this is not.

    The files sent with it follow it as a list of paths, and render as nothing where
    none were.

    Once the trak's root has been shared, `voices` names who wrote each part as
    `@login:` in front of it — a person's words still, and nothing else around
    them. Unshared, the message is bare, exactly as before. }}
{{^voices}}
{{message}}
{{/voices}}
{{#voices}}
{{#gap}}

{{/gap}}
{{#login}}@{{login}}: {{/login}}{{said}}
{{/voices}}
{{> attached}}
