Every unit the engine runs for this trak — each job, process and tool the project
declares — with its kind, where it stands in this checkout, and the triggers that start
it. These are the project's units as the engine loaded them: a job or tool you added or
changed under `.orkestra/` in this checkout is not among them until the branch merges, and
a process this checkout declares is in `process_status` instead. `check_units` says
whether those files load.
