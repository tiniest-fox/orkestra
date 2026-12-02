{{! Resuming a step because the trak's owner answered its `request_server` call with
    Connect. The call is in the session, so only the answer is new.

    **The words follow the list this session was started with, not the press**: a host
    that still cannot dial the server after the owner connected it leaves the session
    without its tools, and a session told it has a server it does not have will try to
    use it. `listed` is whether the server is among this session's MCP servers. }}
{{#listed}}
## `{{server}}` is connected

The owner connected `{{server}}`, and its tools are in this session now.

Carry on with the work this step owes, using them.
{{/listed}}
{{^listed}}
## `{{server}}` is still unavailable

The owner connected `{{server}}`, but the host still does not list it for this session,
so its tools are not here.

Carry on without it. If the work cannot be done without it, say so in what you file.
{{/listed}}
