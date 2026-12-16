import { Either, Option } from "effect"
import { describe, expect, it } from "vitest"
import { parseJob } from "./job-file.js"

const file = (frontmatter: string, body = "bundle install\n"): string =>
  `#!/bin/bash\n# ---\n${frontmatter
    .split("\n")
    .map((l) => `# ${l}`)
    .join("\n")}\n# ---\n\n${body}`

/** The parsed declaration, or the failure's reason — so no assertion is conditional. */
const parse = (text: string, name = "bundle"): unknown =>
  Either.match(parseJob(`jobs/${name}.sh`, name, `/repo/.orkestra/jobs/${name}.sh`, text), {
    onLeft: (e) => e.reason,
    onRight: (j) => j,
  })

describe("a job declaration", () => {
  it("takes its name from the file, starts warm, and has half an hour", () => {
    expect(parse(file("description: The gems."))).toEqual({
      name: "bundle",
      description: "The gems.",
      triggers: [],
      warm: true,
      priority: false,
      needs: [],
      timeoutSeconds: 1800,
      path: "/repo/.orkestra/jobs/bundle.sh",
    })
  })

  it("reads `triggers:`, `warm:`, `needs:` and `timeout_seconds:`", () => {
    expect(
      parse(
        file(
          "description: d\ntriggers: [ruby, rspec]\nwarm: false\nneeds: [db]\ntimeout_seconds: 60",
        ),
      ),
    ).toMatchObject({ triggers: ["ruby", "rspec"], warm: false, needs: ["db"], timeoutSeconds: 60 })
  })

  it("reads `priority:`, and refuses one that is not true or false, naming the file", () => {
    expect(parse(file("description: d\npriority: true"))).toMatchObject({ priority: true })
    const refused = parseJob(
      "jobs/bundle.sh",
      "bundle",
      "/b.sh",
      file("description: d\npriority: 1"),
    )
    expect(Either.getLeft(refused).pipe(Option.map((e) => e.path))).toEqual(
      Option.some("jobs/bundle.sh"),
    )
    expect(parse(file("description: d\npriority: yes"))).toContain("`priority:` true or false")
  })

  it("refuses `ready_seconds:`, since a job is ready when it exits 0", () => {
    expect(parse(file("description: d\nready_seconds: 5"))).toContain("exits 0")
  })

  it("refuses a trigger with a space in it", () => {
    expect(parse(file('description: d\ntriggers: ["bundle exec"]'))).toContain(
      "cannot be a command",
    )
  })

  it("refuses a name another unit's `needs:` could not name", () => {
    expect(parse(file("description: d"), "DB_Prepare")).toContain("lowercase-kebab")
  })

  it("refuses a declaration that runs nothing", () => {
    expect(parse(file("description: d", ""))).toContain("has to run something")
  })

  it("reads `place:`, and names no place where the header names none", () => {
    expect(parse(file("description: d\nplace: host"))).toMatchObject({ place: "host" })
    expect(parse(file("description: d"))).not.toHaveProperty("place")
  })

  it("refuses a `place:` other than `sandbox` or `host`", () => {
    expect(parse(file("description: d\nplace: any"))).toContain(
      "`place:` must be `sandbox` or `host`",
    )
  })
})
