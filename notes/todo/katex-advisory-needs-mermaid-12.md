# KaTeX under mermaid 11 carries GHSA-238p-pmpm-9mq7, fixed only in KaTeX 0.18

`pnpm audit` reports one low advisory: KaTeX before 0.18.2 lets an existing prototype
pollution bypass its `trust` restrictions. mermaid 11 asks for `katex ^0.16.47`, so the
patched KaTeX arrives only with mermaid 12, a major that both the engine's diagram check
and the client's renderer would move to together. An override across KaTeX's 0.16 → 0.18
break is not narrow. The advisory needs a prototype pollution to exist already, and nothing
here renders math through mermaid.

**Trigger:** the change that moves the engine and the client to mermaid 12. Settled when
`pnpm audit` no longer lists `katex`.
