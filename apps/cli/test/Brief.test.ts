import { assert, describe, it } from "@effect/vitest"
import * as Brief from "../src/Brief.ts"

const lines = (...all: ReadonlyArray<string>): string => all.join("\n")

const doneWhen = lines("# Done when", "The file opens in a spreadsheet.")

const withGoal = (...goal: ReadonlyArray<string>): string => lines(...goal, "", doneWhen)

const complete = withGoal("# Goal", "Export invoices.")

const goalProblem = (problem: Brief.Problem["problem"]): ReadonlyArray<Brief.Problem> => [{ section: "Goal", problem }]

const bothMissing: ReadonlyArray<Brief.Problem> = [
  { section: "Goal", problem: "missing" },
  { section: "Done when", problem: "missing" }
]

describe("the sections of a brief", () => {
  it("accepts a brief with both sections", () => {
    assert.deepStrictEqual(Brief.problems(complete), [])
    assert.strictEqual(Brief.goal(complete), "Export invoices.")
  })

  it("names both sections of an empty file", () => {
    assert.deepStrictEqual(Brief.problems(""), bothMissing)
    assert.strictEqual(Brief.goal(""), "")
  })

  it("compares a name without case and keeps accents in the text", () => {
    const brief = lines("# GOAL", "Exportovat účty za březen.", "# done WHEN", "Částky sedí.")

    assert.deepStrictEqual(Brief.problems(brief), [])
    assert.strictEqual(Brief.goal(brief), "Exportovat účty za březen.")
  })

  it("reads Windows line endings", () => {
    const brief = complete.replaceAll("\n", "\r\n")

    assert.deepStrictEqual(Brief.problems(brief), [])
    assert.strictEqual(Brief.goal(brief), "Export invoices.")
  })

  it("skips one byte order mark for the search", () => {
    assert.deepStrictEqual(Brief.problems(`\uFEFF${complete}`), [])
    assert.strictEqual(Brief.goal(`\uFEFF${complete}`), "Export invoices.")
    assert.deepStrictEqual(Brief.problems(`\uFEFF\uFEFF${complete}`), goalProblem("missing"))
  })

  it.each([
    ["a fenced code block", lines("```", "# Goal", "Export invoices.", "```")],
    ["an indented code block", lines("    # Goal", "    Export invoices.")],
    ["a quote", lines("> # Goal", "> Export invoices.")],
    ["a list", lines("- # Goal", "  Export invoices.")],
    ["an HTML comment", lines("<!--", "# Goal", "Export invoices.", "-->")]
  ])("finds no heading inside %s", (_, goal) => {
    assert.deepStrictEqual(Brief.problems(withGoal(goal)), goalProblem("missing"))
  })

  it("finds setext headings", () => {
    const brief = lines("Goal", "====", "Export invoices.", "", "Done when", "---------", "The file opens.")

    assert.deepStrictEqual(Brief.problems(brief), [])
    assert.strictEqual(Brief.goal(brief), "Export invoices.")
  })

  it("leaves closing hashes out of a name", () => {
    assert.deepStrictEqual(Brief.problems(withGoal("## Goal ##", "Export invoices.")), [])
  })

  it("finds the sections after front matter", () => {
    const brief = lines("---", "owner: example", "---", "", complete)

    assert.deepStrictEqual(Brief.problems(brief), [])
    assert.strictEqual(Brief.goal(brief), "Export invoices.")
  })

  it("loses what follows a fence that is never closed", () => {
    const brief = lines("# Goal", "Export invoices.", "```", "# Done when", "The file opens.")

    assert.deepStrictEqual(Brief.problems(brief), [{ section: "Done when", problem: "missing" }])
  })

  it.each(["## Goal: export invoices", "## Goal (from the customer)", "# Goal:", "# **Goal**"])(
    "takes %s for another heading",
    (heading) => {
      assert.deepStrictEqual(Brief.problems(withGoal(heading, "Export invoices.")), goalProblem("missing"))
    }
  )

  it.each([
    ["nothing", lines("# Goal")],
    ["blank lines", lines("# Goal", "", "   ", "")],
    ["sub-headings", lines("# Goal", "## Part one", "### Detail")],
    ["HTML comments", lines("# Goal", "<!-- to be written -->", "", "<!--", "later", "-->")],
    ["the shortest HTML comments", lines("# Goal", "<!--> <!--->")],
    ["a comment that is never closed", lines(doneWhen, "# Goal", "<!-- to be written")],
    ["a line underlined with dashes, which is a sub-heading", lines("# Goal", "Export invoices.", "---")]
  ])("calls a section with %s empty", (_, goal) => {
    assert.deepStrictEqual(Brief.problems(withGoal(goal)), goalProblem("empty"))
    assert.strictEqual(Brief.goal(withGoal(goal)), "")
  })

  it("counts text that follows a comment on its line", () => {
    const brief = withGoal("# Goal", "<!-- short --> Export invoices.")

    assert.deepStrictEqual(Brief.problems(brief), [])
    assert.strictEqual(Brief.goal(brief), "Export invoices.")
  })

  it("leaves comments out of the goal, except one written as code", () => {
    assert.strictEqual(Brief.goal(withGoal("# Goal", "Export invoices. <!-- one sentence -->")), "Export invoices.")
    assert.strictEqual(
      Brief.goal(withGoal("# Goal", "Remove `<!-- draft -->` markers.")),
      "Remove `<!-- draft -->` markers."
    )
  })

  it("counts a code block that holds only a comment", () => {
    assert.deepStrictEqual(Brief.problems(withGoal("# Goal", "```html", "<!-- marker -->", "```")), [])
  })

  it("takes the first line with text under sub-headings as the goal", () => {
    const brief = withGoal("# Goal", "", "## Invoices", "- Export them.", "- Print them.")

    assert.deepStrictEqual(Brief.problems(brief), [])
    assert.strictEqual(Brief.goal(brief), "- Export them.")
  })

  it.each([
    ["a heading of the same level", lines("## Goal", "## Notes", "Export invoices.")],
    ["a heading of a higher level", lines("## Goal", "# Notes", "Export invoices.")],
    ["a named section of a deeper level", lines("# Goal", "## Limits", "Export invoices.")]
  ])("ends a section at %s", (_, goal) => {
    assert.deepStrictEqual(Brief.problems(withGoal(goal)), goalProblem("empty"))
  })

  it.each(["Done when", "Owner said", "Read first", "Limits", "Report"])("ends a section at %s", (name) => {
    assert.deepStrictEqual(Brief.problems(withGoal("# Goal", `## ${name}`, "Text.")), goalProblem("empty"))
  })

  it("is content with one of two sections of a name having text", () => {
    const brief = withGoal("# Goal", "# Goal", "Export invoices.")

    assert.deepStrictEqual(Brief.problems(brief), [])
    assert.strictEqual(Brief.goal(brief), "Export invoices.")
  })
})
