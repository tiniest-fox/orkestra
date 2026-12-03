{{! A message a person sent while a turn ran, written down that turn's pipe. Nothing
    around it, for step-message.md's reasons; the files sent with it follow it, and the
    writer's `@login:` goes in front of it once the root has been shared. }}
{{#login}}@{{login}}: {{/login}}{{message}}
{{> attached}}
