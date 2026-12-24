import { assert, describe, it } from "@effect/vitest"
import * as Option from "effect/Option"
import * as Markdown from "@/lib/Markdown.ts"

const lines = (...all: ReadonlyArray<string>): string => all.join("\n")

const doneWhen = lines("# Done when", "The file opens in a spreadsheet.")

const withGoal = (...goal: ReadonlyArray<string>): string => lines(...goal, "", doneWhen)

const complete = withGoal("# Goal", "Export invoices.")

const sections = (text: string) => Markdown.sections(text, ["Goal", "Done when", "Limits"])

const goal = (text: string) => sections(text)("Goal")

/** A section that is there, with these lines. */
const found = (...all: ReadonlyArray<string>) => Option.some(all)

const nothing = found()

const absent = Option.none<ReadonlyArray<string>>()

describe("the sections of a text", () => {
  it("has the lines under a heading", () => {
    assert.deepStrictEqual(goal(complete), found("Export invoices."))
    assert.deepStrictEqual(sections(complete)("Done when"), found("The file opens in a spreadsheet."))
    assert.deepStrictEqual(sections(complete)("Limits"), absent)
  })

  it("is not there in an empty text", () => {
    assert.deepStrictEqual(goal(""), absent)
  })

  it("compares a name without case and keeps accents in the text", () => {
    const text = lines("# GOAL", "Exportovat účty za březen.", "# done WHEN", "Částky sedí.")

    assert.deepStrictEqual(goal(text), found("Exportovat účty za březen."))
    assert.deepStrictEqual(sections(text)("Done when"), found("Částky sedí."))
  })

  it("reads Windows line endings", () => {
    assert.deepStrictEqual(goal(complete.replaceAll("\n", "\r\n")), found("Export invoices."))
  })

  it("skips one byte order mark for the search", () => {
    assert.deepStrictEqual(goal(`\uFEFF${complete}`), found("Export invoices."))
    assert.deepStrictEqual(goal(`\uFEFF\uFEFF${complete}`), absent)
  })

  it.each([
    ["a fenced code block", lines("```", "# Goal", "Export invoices.", "```")],
    ["an indented code block", lines("    # Goal", "    Export invoices.")],
    ["a quote", lines("> # Goal", "> Export invoices.")],
    ["a list", lines("- # Goal", "  Export invoices.")],
    ["an HTML comment", lines("<!--", "# Goal", "Export invoices.", "-->")]
  ])("has no heading inside %s", (_, part) => {
    assert.deepStrictEqual(goal(withGoal(part)), absent)
  })

  it("finds setext headings", () => {
    const text = lines("Goal", "====", "Export invoices.", "", "Done when", "---------", "The file opens.")

    assert.deepStrictEqual(goal(text), found("Export invoices."))
    assert.deepStrictEqual(sections(text)("Done when"), found("The file opens."))
  })

  it("leaves closing hashes out of a name", () => {
    assert.deepStrictEqual(goal(withGoal("## Goal ##", "Export invoices.")), found("Export invoices."))
  })

  it("finds the sections after front matter", () => {
    assert.deepStrictEqual(goal(lines("---", "owner: example", "---", "", complete)), found("Export invoices."))
  })

  it("loses what follows a fence that is never closed", () => {
    const text = lines("# Goal", "Export invoices.", "```", "# Done when", "The file opens.")

    assert.deepStrictEqual(sections(text)("Done when"), absent)
  })

  it.each(["## Goal: export invoices", "## Goal (from the customer)", "# Goal:", "# **Goal**"])(
    "takes %s for another heading",
    (heading) => {
      assert.deepStrictEqual(goal(withGoal(heading, "Export invoices.")), absent)
    }
  )

  it.each([
    ["nothing", lines("# Goal")],
    ["blank lines", lines("# Goal", "", "   ", "")],
    ["sub-headings", lines("# Goal", "## Part one", "### Detail")],
    ["HTML comments", lines("# Goal", "<!-- to be written -->", "", "<!--", "later", "-->")],
    ["the shortest HTML comments", lines("# Goal", "<!--> <!--->")],
    ["a comment that is never closed", lines(doneWhen, "# Goal", "<!-- to be written")],
    ["a line underlined with dashes, which is a sub-heading", lines("# Goal", "Export invoices.", "---")],
    ["a list item with only a comment", lines("# Goal", "- <!-- what -->")],
    ["a quote with only a comment", lines("# Goal", "> <!-- todo -->")],
    ["list and quote markers alone", lines("# Goal", "-", "+", "*", "", ">", "", "1.", "2)", "", "> - > <!-- a -->")],
    ["a task box with only a comment", lines("# Goal", "- [ ] <!-- what -->", "- [x]")],
    ["an empty code block", lines("# Goal", "```sh", "```", "~~~", "~~~")],
    ["an empty code block in a list and in a quote", lines("# Goal", "- ```", "  ```", "", "> ~~~", "> ~~~")],
    ["horizontal rules", lines("# Goal", "", "---", "", "***", "", "_ _ _")],
    ["a horizontal rule in a quote and in a list", lines("# Goal", "> ---", "", "* ___")],
    ["link definitions", lines("# Goal", "[one]: https://example.com", "[two]: <https://example.com/a b>")],
    ["a link definition of two lines", lines("# Goal", "[one]: https://example.com", "'Title'")],
    ["a link definition in a quote and in a list", lines("# Goal", "> [one]: /a", "", "- [two]: /b")]
  ])("has no line in a section with %s", (_, part) => {
    assert.deepStrictEqual(goal(withGoal(part)), nothing)
  })

  it("counts text that follows a comment on its line", () => {
    assert.deepStrictEqual(goal(withGoal("# Goal", "<!-- short --> Export invoices.")), found("Export invoices."))
  })

  it("leaves comments out of a line, except one written as code", () => {
    assert.deepStrictEqual(
      goal(withGoal("# Goal", "Export invoices. <!-- one sentence -->")),
      found("Export invoices.")
    )
    assert.deepStrictEqual(
      goal(withGoal("# Goal", "Remove `<!-- draft -->` markers.")),
      found("Remove `<!-- draft -->` markers.")
    )
  })

  it.each([
    ["an unfilled list item", lines("- <!-- what -->", "- Export invoices."), "- Export invoices."],
    ["a code fence", lines("```sh", "bun run export", "```"), "bun run export"],
    ["a code fence in a quote", lines("> ```sh", "> bun run export", "> ```"), "> bun run export"],
    ["a code fence in a list", lines("- ~~~", "  bun run export", "  ~~~"), "bun run export"],
    ["a horizontal rule", lines("***", "Export invoices."), "Export invoices."],
    ["a link definition", lines("[one]: https://example.com", "Export invoices."), "Export invoices."]
  ])("takes no line from %s", (_, part, only) => {
    assert.deepStrictEqual(goal(withGoal("# Goal", part)), found(only))
  })

  it.each([
    "- [ ] Export.",
    "-5 degrees",
    "1.5 times faster",
    "```inline``` code",
    "[ ]",
    "--- draft",
    "[one]: see the appendix"
  ])("counts %s as text", (text) => {
    assert.deepStrictEqual(goal(withGoal("# Goal", text)), found(text))
  })

  it("counts a line of markers inside a code block, where it is code", () => {
    assert.deepStrictEqual(goal(withGoal("# Goal", "```", "-", "```")), found("-"))
  })

  it("counts a rule and a link definition inside a code block, where they are code", () => {
    assert.deepStrictEqual(goal(withGoal("# Goal", "```", "---", "[a]: /b", "```")), found("---", "[a]: /b"))
  })

  it("counts a code block that holds only a comment", () => {
    assert.deepStrictEqual(goal(withGoal("# Goal", "```html", "<!-- marker -->", "```")), found("<!-- marker -->"))
  })

  it("has the lines under sub-headings", () => {
    const text = withGoal("# Goal", "", "## Invoices", "- Export them.", "- Print them.")

    assert.deepStrictEqual(goal(text), found("- Export them.", "- Print them."))
  })

  it.each([
    ["a heading of the same level", lines("## Goal", "## Notes", "Export invoices.")],
    ["a heading of a higher level", lines("## Goal", "# Notes", "Export invoices.")],
    ["a named section of a deeper level", lines("# Goal", "## Limits", "Export invoices.")]
  ])("ends a section at %s", (_, part) => {
    assert.deepStrictEqual(goal(withGoal(part)), nothing)
  })

  it("finds no section in a text nested too deeply for the parser, and does not throw", () => {
    const text = lines(complete, "", `${"> ".repeat(20_000)}deep`)

    assert.deepStrictEqual(goal(text), absent)
    assert.deepStrictEqual(sections(text)("Done when"), absent)
  })

  // Each text is one that a pattern or a walk of quadratic time needs many seconds for.
  it.each([
    ["emphasis marks without a pair", `# Goal\n${"_foo_bar ".repeat(28_000)}`],
    ["comments that never end", `# Goal\n${"<!-- ".repeat(50_000)}`],
    ["backticks without a pair", `# Goal\nx${"`".repeat(250_000)}`],
    ["tildes before a line separator", `# Goal\n<div>\n${"~".repeat(100_000)}\u2028x`],
    ["headings", "# Goal\n".repeat(150_000)]
  ])("reads a long text of %s in under a second", (_, text) => {
    const from = performance.now()

    goal(text)

    assert.isBelow(performance.now() - from, 1000)
  })

  it("reads a line that ends with a carriage return alone", () => {
    assert.deepStrictEqual(goal(complete.replaceAll("\n", "\r")), found("Export invoices."))
  })

  it.each([
    ["a run of two before a comment and one after", "`` <!-- a --> `", "``  `"],
    ["a longer run inside it", "` ``` <!-- a --> `", "` ``` <!-- a --> `"]
  ])("takes a code span to end at a run of as many backticks: %s", (_, line, read) => {
    assert.deepStrictEqual(goal(withGoal("# Goal", line)), found(read))
  })

  it("has the lines of every section of a name", () => {
    assert.deepStrictEqual(goal(withGoal("# Goal", "# Goal", "Export invoices.")), found("Export invoices."))
  })
})
