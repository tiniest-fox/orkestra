# An archive is refused after a failed seed that killed a turn

A seed that fails beside a turn files that turn's session on `SeedFailed`, and `ranAfter` in
`src/workflow/domain/kept-work.ts` reads any session there as work that may have written. So a
drop in the checkout the seed left with no git repository fails with `SeedFailed ran with
nothing committed`, though the seed gate held every shell, read and write call of that turn. A
person has to press Rebuild and then Restart. Found by reading.

**Trigger:** a person meets that error on an archive. Settled by deciding whether a turn the seed
gate held can have written anything, and reading `SeedFailed` as having run nothing if it cannot.
