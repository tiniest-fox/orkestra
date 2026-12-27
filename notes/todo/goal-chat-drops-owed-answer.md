# A chat on a failed goal drops the person's answer or report the turn was to hear

A goal's composer turn owed for `Answered` or `Reported` fails, and the person chats instead
of pressing Retry. `acted` in `src/workflow/domain/goal.ts` puts `Said` in place of `owed`,
so the next prompt holds the chat and not the answer; `escalation` or `action` was cleared
as the person answered. A parent's `message_subgoal` and a message left waiting as the turn
fails do the same. `Goal.serverAnswer` keeps a server's answer through this, and holds only
that. Found by reading.

**Trigger:** a composer asks again for something the person had already answered. Settled
once an answer or a report is kept beside `owed` until a turn that was told it ends or is
stopped, as `serverAnswer` is, without one kept answer displacing another.
