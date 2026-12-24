/**
 * Finds the sections of a brief. A section starts at a top-level heading that carries its name and runs to the next
 * heading of the same or a higher level, or to the next named section. The brief is only read here: the text that is
 * kept is the text the person wrote.
 */
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Marked from "marked"

const required = ["Goal", "Done when"] as const

type Section = (typeof required)[number]

export type Problem = { readonly section: Section; readonly problem: "missing" | "empty" }

/** Every section a brief can name, in the form headings are compared in. */
const named = [...required, "Owner said", "Read first", "Limits", "Report"].map((name) => name.toLowerCase())

const Heading = Schema.Struct({ type: Schema.Literal("heading"), depth: Schema.Int, text: Schema.String })

const asHeading = Schema.decodeUnknownOption(Heading)

const nameOf = (heading: typeof Heading.Type): string => heading.text.trim().toLowerCase()

/** An HTML comment, or a code span, which is matched so that a comment written inside one stays. */
const commentOrCodeSpan = /(`+)[\s\S]*?\1|<!--(?:-?>|[\s\S]*?-->)/g

/** A comment that is never closed hides the rest of its HTML block. */
const unclosedComment = /<!--[\s\S]*$/

/** The lines of a block that say something. Blank lines, sub-headings and HTML comments say nothing. */
const textLines = (token: Marked.Token): ReadonlyArray<string> => {
  if (token.type === "space" || token.type === "heading") return []
  const uncommented =
    token.type === "code"
      ? token.raw
      : token.raw.replace(commentOrCodeSpan, (match) => (match.startsWith("<!--") ? "" : match))
  const visible = token.type === "html" ? uncommented.replace(unclosedComment, "") : uncommented
  return visible
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
}

const endsSection = (token: Marked.Token, depth: number): boolean =>
  Option.exists(asHeading(token), (next) => next.depth <= depth || named.includes(nameOf(next)))

/** The lines with text in every section of this name, or none when the brief has no such heading. */
const linesUnder = (tokens: ReadonlyArray<Marked.Token>, section: Section): Option.Option<ReadonlyArray<string>> => {
  const bodies = tokens.flatMap((token, index) =>
    Option.toArray(asHeading(token))
      .filter((heading) => nameOf(heading) === section.toLowerCase())
      .map(({ depth }) => Array.takeWhile(tokens.slice(index + 1), (next) => !endsSection(next, depth)))
  )
  return Array.match(bodies, {
    onEmpty: () => Option.none(),
    onNonEmpty: (found) => Option.some(found.flat().flatMap(textLines))
  })
}

/** A byte order mark would hide a heading on the first line, so the search skips one. */
const blocks = (brief: string): ReadonlyArray<Marked.Token> => Marked.lexer(brief.replace(/^\uFEFF/, ""))

/** What keeps the brief from being accepted: each required section that is missing or has no text. */
export const problems = (brief: string): ReadonlyArray<Problem> => {
  const tokens = blocks(brief)
  return required.flatMap((section): ReadonlyArray<Problem> =>
    Option.match(linesUnder(tokens, section), {
      onNone: () => [{ section, problem: "missing" }],
      onSome: (lines) => (lines.length === 0 ? [{ section, problem: "empty" }] : [])
    })
  )
}

/** The first line with text under `Goal`, or an empty string. */
export const goal = (brief: string): string =>
  Option.getOrElse(Option.flatMap(linesUnder(blocks(brief), "Goal"), Array.head), () => "")
