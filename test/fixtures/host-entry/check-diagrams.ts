// A host's entry point that checks each diagram named on the command line and prints the
// answers as JSON. It never closes the layer, so it exits only if a parser waiting for the
// next diagram does not hold it open.

import { Effect, ManagedRuntime } from "effect"
import { MermaidDiagramsLayer } from "../../../src/agent/adapters/diagrams-mermaid.js"
import { Diagrams } from "../../../src/agent/ports/diagrams.js"
import { DIAGRAM_PARSER } from "../../../src/app/packaged.js"

const answers = await ManagedRuntime.make(MermaidDiagramsLayer(DIAGRAM_PARSER)).runPromise(
  Effect.flatMap(Diagrams, (diagrams) =>
    Effect.forEach(process.argv.slice(2), (source) =>
      Effect.map(diagrams.refusal(source), (reason) => reason ?? "accepted"),
    ),
  ),
)
process.stdout.write(JSON.stringify(answers))
