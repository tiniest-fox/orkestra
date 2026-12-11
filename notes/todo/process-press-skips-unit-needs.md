# A process started by a press does not wait for the jobs and tools it needs

A process's `needs:` may name a job or a tool. The units scheduler readies those when the
process starts as a unit, warm or through a trigger. A press, an agent's `processes:` or the
`start_process` tool starts the process through the hosted-process supervisor, which starts
only the processes it needs and skips the rest. A hosted process's own spawn also gets
neither the shim directory on `PATH` nor `BASH_ENV`.

**Trigger:** a project declares a process that `needs:` a job, and a press starts it before
the job passed. Settled once every start of a process goes through the units scheduler, and
its spawn has the shim directory first on `PATH`.
