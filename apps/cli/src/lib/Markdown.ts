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

/**
 * An HTML comment, or a code span, which is matched so that a comment written inside one stays. A code span ends at the
 * next run of as many backticks. A comment that has no end is matched with all that follows it, so that no later
 * opening is searched for an end again: a brief with many of them would take quadratic time.
 */
const commentOrCodeSpan = /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|<!--(?:-?>|[\s\S]*?-->|[\s\S]*$)/g

/** A comment that is never closed hides the rest of its HTML block. */
const unclosedComment = /<!--[\s\S]*$/

/** The markers that open list items and quotes, however they are nested. A task box belongs to its list item. */
const markers = /^(?:(?:>|(?:[-+*]|\d{1,9}[.)])(?=\s|$)(?:\s+\[[ xX]\](?=\s|$))?)\s*)*/

/**
 * A line that opens or closes a fenced code block. It asks for three tildes and not for three or more, which would take
 * quadratic time on a long run of them before a line separator, where `.` stops.
 */
const codeFence = /^(?:`{3,}[^`]*|~{3}.*)$/

/** The parser's own rules for a line that draws a horizontal rule and for one that defines a link. Neither is shown. */
const { hr, def } = Marked.Lexer.rules.block.normal

const saysSomething = (line: string): boolean => {
  const rest = line.replace(markers, "")
  return rest !== "" && !codeFence.test(rest) && !hr.test(rest) && !def.test(rest)
}

const trimmedLines = (text: string): ReadonlyArray<string> => text.split("\n").map((line) => line.trim())

/** The lines that say something in a block that is not code. */
const proseLines = (token: Marked.Token): ReadonlyArray<string> => {
  // A link definition can go on to a second line, so it is told by its block and not line by line.
  if (token.type === "space" || token.type === "heading" || token.type === "def") return []
  const uncommented = token.raw.replace(commentOrCodeSpan, (match) =>
    match.startsWith("<!--") && match.endsWith("-->") ? "" : match
  )
  const visible = token.type === "html" ? uncommented.replace(unclosedComment, "") : uncommented
  return trimmedLines(visible).filter(saysSomething)
}

/**
 * The lines of a block that say something. Blank lines, sub-headings, HTML comments, code fences, horizontal rules, link
 * definitions and list or quote markers with nothing after them say nothing. A code block at the top level is taken as
 * code: each of its lines that is not blank counts, comments, rules and markers included.
 *
 * A list or a quote is read line by line, each line by its own form and not as Markdown shows it. There the second line
 * of a link definition counts, and a comment in code is removed unless the backticks around it pair as a code span. In
 * those and in any other block that is not code, a line shaped like a rule or a definition says nothing, even where
 * Markdown shows it.
 */
const textLines = (token: Marked.Token): ReadonlyArray<string> =>
  Option.match(asCodeBlock(token), {
    onNone: () => proseLines(token),
    onSome: ({ text }) => trimmedLines(text).filter((line) => line !== "")
  })

/**
 * The text as the parser is to search it. A byte order mark would hide a heading on the first line, so one is skipped,
 * and the parser takes only "\n" for the end of a line.
 */
const searched = (text: string): string => text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")

/**
 * The top-level blocks of the text. Nothing inside a line is parsed, which the parser takes quadratic time for on some
 * texts. It calls itself for every level of nesting and throws when a text is nested too deeply for it. Such a text has
 * no blocks, and so no sections.
 */
const blocks = (text: string): ReadonlyArray<Marked.Token> =>
  Result.try(() => new Marked.Lexer().blockTokens(searched(text), [])).pipe(Result.getOrElse(() => []))

/** The lines that say something in every section of this name, or none when the text has no heading of the name. */
export type Sections<Name extends string> = (name: Name) => Option.Option<ReadonlyArray<string>>

/** A heading that carries one of the names, while the blocks under it are walked. */
type Open = { readonly name: string; readonly depth: number }

/** Reads the text once, for sections of these names. */
export const sections = <const Name extends string>(text: string, names: ReadonlyArray<Name>): Sections<Name> => {
  const known = names.map(comparable)
  const opened = (open: Option.Option<Open>, token: Marked.Token): Option.Option<Open> =>
    Option.match(asHeading(token), {
      onNone: () => open,
      onSome: (heading) => {
        const name = comparable(heading.text)
        return known.includes(name)
          ? Option.some({ name, depth: heading.depth })
          : Option.filter(open, ({ depth }) => heading.depth > depth)
      }
    })
  // Every block that stands in a section, the heading that starts it included, with the name of the section.
  const [, placed] = Array.mapAccum(blocks(text), Option.none<Open>(), (open, token) => {
    const section = opened(open, token)
    return [section, Option.map(section, ({ name }) => ({ name, token }))]
  })
  const inSections = Array.getSomes(placed)
  return (name) =>
    Array.match(
      inSections.filter((block) => block.name === comparable(name)),
      {
        onEmpty: () => Option.none(),
        onNonEmpty: (found) => Option.some(found.flatMap(({ token }) => textLines(token)))
      }
    )
}
