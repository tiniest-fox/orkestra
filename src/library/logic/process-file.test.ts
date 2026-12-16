import { Either, Option } from "effect"
import { describe, expect, it } from "vitest"
import { parseProcess } from "./process-file.js"

const file = (frontmatter: string, body = 'exec vite --port "$PORT"\n'): string =>
  `#!/bin/bash\n# ---\n${frontmatter
    .split("\n")
    .map((l) => `# ${l}`)
    .join("\n")}\n# ---\n\n${body}`

/** The parsed declaration, or the failure's reason — so no assertion is conditional. */
const parse = (text: string, name = "dev"): unknown =>
  Either.match(
    parseProcess(`processes/${name}.sh`, name, `/repo/.orkestra/processes/${name}.sh`, text),
    { onLeft: (e) => e.reason, onRight: (p) => p },
  )

describe("a hosted process declaration", () => {
  it("takes its name from the file and defaults to no page and thirty seconds to come up", () => {
    expect(parse(file("description: The dev server."))).toEqual({
      name: "dev",
      description: "The dev server.",
      page: false,
      readySeconds: 30,
      needs: [],
      triggers: [],
      warm: false,
      priority: false,
      path: "/repo/.orkestra/processes/dev.sh",
    })
  })

  it("reads `page:` and `ready_seconds:`", () => {
    expect(parse(file("description: d\npage: true\nready_seconds: 90"))).toMatchObject({
      page: true,
      readySeconds: 90,
    })
  })

  it("reads `needs:` as the names of the processes to start first", () => {
    expect(parse(file("description: d\nneeds: [web, api]"))).toMatchObject({
      needs: ["web", "api"],
    })
  })

  it("refuses `needs:` that is not a list of names", () => {
    expect(parse(file("description: d\nneeds: web"))).toContain(
      "`needs:` and `triggers:` lists of names",
    )
  })

  it("reads `triggers:` and `warm:`", () => {
    expect(parse(file("description: d\ntriggers: [psql]\nwarm: true"))).toMatchObject({
      triggers: ["psql"],
      warm: true,
    })
  })

  it("reads `priority:`, and refuses one that is not true or false, naming the file", () => {
    expect(parse(file("description: d\npriority: true"))).toMatchObject({ priority: true })
    const refused = parseProcess(
      "processes/dev.sh",
      "dev",
      "/d.sh",
      file("description: d\npriority: 1"),
    )
    expect(Either.getLeft(refused).pipe(Option.map((e) => e.path))).toEqual(
      Option.some("processes/dev.sh"),
    )
    expect(parse(file("description: d\npriority: yes"))).toContain("`priority:` true or false")
  })

  it("refuses a trigger that is a path", () => {
    expect(parse(file("description: d\ntriggers: [bin/psql]"))).toContain("cannot be a command")
  })

  it("refuses `port:`, because the engine picks the port, and points to `fixed_port:`", () => {
    const reason = parse(file("description: d\nport: 5173"))
    expect(reason).toContain("the engine picks the port")
    expect(reason).toContain("`fixed_port:`")
  })

  it("reads `fixed_port:` as the port the script is handed", () => {
    expect(parse(file("description: d\nfixed_port: 5432"))).toMatchObject({ fixedPort: 5432 })
  })

  it.each(["0", "65536", "54.32", "postgres"])("refuses `fixed_port: %s`", (port) => {
    expect(parse(file(`description: d\nfixed_port: ${port}`))).toContain(
      "`fixed_port:` a whole number from 1 to 65535",
    )
  })

  it("refuses `fixed_port:` beside `page: true`, which nothing here could open", () => {
    expect(parse(file("description: d\npage: true\nfixed_port: 5432"))).toContain(
      "`fixed_port:` cannot have `page: true`",
    )
  })

  it("refuses `timeout_seconds:`, which is a check's and means nothing for a server", () => {
    expect(parse(file("description: d\ntimeout_seconds: 60"))).toContain("`ready_seconds:`")
  })

  it("refuses a name that would not make an environment variable", () => {
    expect(parse(file("description: d"), "Dev_Server")).toContain("lowercase-kebab")
  })

  it("refuses a declaration that starts nothing", () => {
    expect(parse(file("description: d", ""))).toContain("has to start something")
  })

  it("reads `place:`, and refuses one other than `sandbox` or `host`", () => {
    expect(parse(file("description: d\nplace: sandbox"))).toMatchObject({ place: "sandbox" })
    expect(parse(file("description: d\nplace: any"))).toContain(
      "`place:` must be `sandbox` or `host`",
    )
  })
})
