# A retry does not send the message a turn failed before reading

A person's chat resumes a step or the composer, and the turn fails before the CLI is
spawned: its sandbox could not be readied, or its session could not be copied in. The retry
resumes the session with "Carry on from where you left off.", and the session never held
the message, so the agent does not see it. The message stays on the trak's log, and the
person can send it again. A goal composer's retry does send it. Found in the prompt
transcripts of `test/e2e/session-copy-in.test.ts`.

**Trigger:** a person retries such a turn and the agent answers without their message.
Settled once a turn that failed with no session announced is retried on the trigger it
failed on.
