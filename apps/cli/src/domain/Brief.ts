/**
 * A brief is the text that asks for a run. It is accepted when each required section has text. A section starts at a
 * top-level heading that carries its name and runs to the next heading of the same or a higher level, or to the next
 * named section. The sections are only looked for here: the text that is kept is the text the person wrote.
 */
import * as Array from "effect/Array"
import * as Brand from "effect/Brand"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Schema from "effect/Schema"
import * as Marked from "marked"
import * as Text from "@/domain/Text.ts"

const requiredSections = ["Goal", "Done when"] as const

/** Every section a brief can name. */
const sections = [...requiredSections, "Owner said", "Read first", "Limits", "Report"] as const

type Section = (typeof sections)[number]

const RequiredSection = Schema.Literals(requiredSections)

/** A brief that was accepted. `accept` makes one, and so does reading one that was stored. */
export const Brief = Text.Text.pipe(Schema.brand("Brief"))

export type Brief = typeof Brief.Type

/** What keeps a required section from counting. */
export const SectionProblem = Schema.TaggedUnion({
  SectionMissing: { section: RequiredSection },
  SectionEmpty: { section: RequiredSection }
})

export type SectionProblem = typeof SectionProblem.Type

export class BriefIncomplete extends Schema.TaggedError<BriefIncomplete, { readonly brand: unique symbol }>()(
  "BriefIncomplete",
  {
    problems: Schema.NonEmptyArray(SectionProblem)
  }
) {}

const Heading = Schema.Struct({ type: Schema.Literal("heading"), depth: Schema.Int, text: Schema.String })

const asHeading = Schema.decodeUnknownOption(Heading)

const CodeBlock = Schema.Struct({ type: Schema.Literal("code"), text: Schema.String })

const asCodeBlock = Schema.decodeUnknownOption(CodeBlock)

/** Headings and section names are compared in this form. */
const comparable = (name: string): string => name.trim().toLowerCase()

const sectionNames = sections.map(comparable)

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

const endsSection = (token: Marked.Token, depth: number): boolean =>
  Option.exists(asHeading(token), (next) => next.depth <= depth || sectionNames.includes(comparable(next.text)))

/** The lines that say something in every section of this name, or none when the brief has no such heading. */
const linesUnder = (tokens: ReadonlyArray<Marked.Token>, section: Section): Option.Option<ReadonlyArray<string>> => {
  const bodies = tokens.flatMap((token, index) =>
    Option.toArray(asHeading(token))
      .filter((heading) => comparable(heading.text) === comparable(section))
      .map(({ depth }) => Array.takeWhile(tokens.slice(index + 1), (next) => !endsSection(next, depth)))
  )
  return Array.match(bodies, {
    onEmpty: () => Option.none(),
    onNonEmpty: (found) => Option.some(found.flat().flatMap(textLines))
  })
}

/**
 * The top-level blocks of the text. A byte order mark would hide a heading on the first line, so the search skips one.
 * The parser calls itself for every level of nesting and throws when a text is nested too deeply for it. Such a text
 * has no blocks, and so no sections.
 */
const blocks = (text: Text.Text): ReadonlyArray<Marked.Token> =>
  Result.try(() => Marked.lexer(text.replace(/^\uFEFF/, ""))).pipe(Result.getOrElse(() => []))

const problemWith = (
  tokens: ReadonlyArray<Marked.Token>,
  section: typeof RequiredSection.Type
): Option.Option<SectionProblem> =>
  Option.match(linesUnder(tokens, section), {
    onNone: () => Option.some(SectionProblem.cases.SectionMissing.make({ section })),
    onSome: (lines) =>
      lines.length === 0 ? Option.some(SectionProblem.cases.SectionEmpty.make({ section })) : Option.none()
  })

const accepted = Brand.nominal<Brief>()

/** The text as a brief when every required section has text, or else what is wrong with each one that has none. */
export const accept = (text: Text.Text): Result.Result<Brief, BriefIncomplete> => {
  const tokens = blocks(text)
  const problems = requiredSections.flatMap((section) => Option.toArray(problemWith(tokens, section)))
  return Array.match(problems, {
    onEmpty: () => Result.succeed(accepted(text)),
    onNonEmpty: (found) => Result.fail(new BriefIncomplete({ problems: found }))
  })
}

/** The first line under `Goal` that says something. A stored brief is not checked again when it is read, so it may have none. */
export const goal = (brief: Brief): Option.Option<Text.Text> =>
  linesUnder(blocks(brief), "Goal").pipe(
    Option.flatMap(Array.head),
    Option.map((line) => Text.Text.make(line))
  )
