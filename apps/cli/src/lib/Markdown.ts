/**
 * Sections of a Markdown text. A section starts at a top-level heading that carries its name and runs to the next heading
 * of the same or a higher level, or to the next heading that carries one of the names. The sections are only looked for
 * here: the text itself is never written again.
 */
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Marked from "marked"
import * as Schema from "@/lib/Schema.ts"

const Heading = Schema.Struct({ type: Schema.Literal("heading"), depth: Schema.Int, text: Schema.String })

const asHeading = Schema.decodeUnknownOption(Heading)

const CodeBlock = Schema.Struct({ type: Schema.Literal("code"), text: Schema.String })

const asCodeBlock = Schema.decodeUnknownOption(CodeBlock)

/** Headings and section names are compared in this form. */
const comparable = (name: string): string => name.trim().toLowerCase()

/** An HTML comment, or a code span, which is matched so that a comment written inside one stays. */
const commentOrCodeSpan = /(`+)[\s\S]*?\1|<!--(?:-?>|[\s\S]*?-->)/g

/** A comment that is never closed hides the rest of its HTML block. */
const unclosedComment = /<!--[\s\S]*$/

/** The markers that open list items and quotes, however they are nested. A task box belongs to its list item. */
const markers = /^(?:(?:>|(?:[-+*]|\d{1,9}[.)])(?=\s|$)(?:\s+\[[ xX]\](?=\s|$))?)\s*)*/

/** A line that opens or closes a fenced code block. */
const codeFence = /^(?:`{3,}[^`]*|~{3,}.*)$/

const saysSomething = (line: string): boolean => {
  const rest = line.replace(markers, "")
  return rest !== "" && !codeFence.test(rest)
}

const trimmedLines = (text: string): ReadonlyArray<string> => text.split("\n").map((line) => line.trim())

/** The lines that say something in a block that is not code. */
const proseLines = (token: Marked.Token): ReadonlyArray<string> => {
  if (token.type === "space" || token.type === "heading") return []
  const uncommented = token.raw.replace(commentOrCodeSpan, (match) => (match.startsWith("<!--") ? "" : match))
  const visible = token.type === "html" ? uncommented.replace(unclosedComment, "") : uncommented
  return trimmedLines(visible).filter(saysSomething)
}

/**
 * The lines of a block that say something. Blank lines, sub-headings, HTML comments, code fences and list or quote
 * markers with nothing after them say nothing. A code block at the top level is taken as code: each of its lines that is
 * not blank counts, comments and markers included.
 */
const textLines = (token: Marked.Token): ReadonlyArray<string> =>
  Option.match(asCodeBlock(token), {
    onNone: () => proseLines(token),
    onSome: ({ text }) => trimmedLines(text).filter((line) => line !== "")
  })

/**
 * The top-level blocks of the text. A byte order mark would hide a heading on the first line, so the search skips one.
 * The parser calls itself for every level of nesting and throws when a text is nested too deeply for it. Such a text
 * has no blocks, and so no sections.
 */
const blocks = (text: string): ReadonlyArray<Marked.Token> =>
  Result.try(() => Marked.lexer(text.replace(/^\uFEFF/, ""))).pipe(Result.getOrElse(() => []))

/** The lines that say something in every section of this name, or none when the text has no heading of the name. */
export type Sections<Name extends string> = (name: Name) => Option.Option<ReadonlyArray<string>>

/** Reads the text once, for sections of these names. */
export const sections = <const Name extends string>(text: string, names: ReadonlyArray<Name>): Sections<Name> => {
  const tokens = blocks(text)
  const known = names.map(comparable)
  const ends = (token: Marked.Token, depth: number): boolean =>
    Option.exists(asHeading(token), (next) => next.depth <= depth || known.includes(comparable(next.text)))
  return (name) => {
    const bodies = tokens.flatMap((token, index) =>
      Option.toArray(asHeading(token))
        .filter((heading) => comparable(heading.text) === comparable(name))
        .map(({ depth }) => Array.takeWhile(tokens.slice(index + 1), (next) => !ends(next, depth)))
    )
    return Array.match(bodies, {
      onEmpty: () => Option.none(),
      onNonEmpty: (found) => Option.some(found.flat().flatMap(textLines))
    })
  }
}
