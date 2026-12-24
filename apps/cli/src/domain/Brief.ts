/**
 * A brief is the text that asks for a run. It is accepted when each required section has text. The text that is kept is
 * the text the person wrote.
 */
import * as Array from "effect/Array"
import * as Brand from "effect/Brand"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Markdown from "@/lib/Markdown.ts"
import * as Schema from "@/lib/Schema.ts"
import type * as Sentence from "@/lib/Sentence.ts"

const requiredSections = ["Goal", "Done when"] as const

/** Every section a brief can name. */
const sections = [...requiredSections, "Owner said", "Read first", "Limits", "Report"] as const

const RequiredSection = Schema.Literals(requiredSections)

/** A brief that was accepted. `accept` makes one, and so does reading one that was stored. */
export const Brief = Schema.Text.pipe(Schema.brand("Brief"))

export type Brief = typeof Brief.Type

export const SectionMissing = Schema.TaggedStruct("SectionMissing", { section: RequiredSection })

export const SectionEmpty = Schema.TaggedStruct("SectionEmpty", { section: RequiredSection })

/** What keeps a required section from counting. */
export const Problem = Schema.Union([SectionMissing, SectionEmpty])

export type Problem = typeof Problem.Type

export class Incomplete extends Schema.TaggedError<Incomplete, { readonly brand: unique symbol }>()("BriefIncomplete", {
  problems: Schema.NonEmptyArray(Problem)
}) {
  /** The sections that have a problem. */
  get sections(): ReadonlyArray<string> {
    return this.problems.map(({ section }) => section)
  }

  /** One line for each problem, which says what to write. */
  override get message(): Sentence.Sentence {
    return this.problems.map(sentenceOf).reduce((lines, line): Sentence.Sentence => `${lines}\n${line}`)
  }
}

const sentenceOf = ({ _tag, section }: Problem): Sentence.Sentence =>
  _tag === "SectionMissing"
    ? `The brief has no "${section}" section. Put "# ${section}" alone on its own line, with the text under it.`
    : `The "${section}" section is empty. Write its text on the lines under the heading.`

const accepted = Brand.nominal<Brief>()

/** The text as a brief when every required section has text, or else what is wrong with each one that has none. */
export const accept = (text: Schema.Text): Result.Result<Brief, Incomplete> => {
  const linesUnder = Markdown.sections(text, sections)
  const problems = requiredSections.flatMap((section): ReadonlyArray<Problem> =>
    Option.match(linesUnder(section), {
      onNone: () => [SectionMissing.make({ section })],
      onSome: (lines) => (lines.length === 0 ? [SectionEmpty.make({ section })] : [])
    })
  )
  return Array.match(problems, {
    onEmpty: () => Result.succeed(accepted(text)),
    onNonEmpty: (found) => Result.fail(new Incomplete({ problems: found }))
  })
}

/** The first line under `Goal` that says something. A stored brief is not checked again when it is read, so it may have none. */
export const goal = (brief: Brief): Option.Option<Schema.Text> => {
  const linesUnder = Markdown.sections(brief, sections)
  return linesUnder("Goal").pipe(
    Option.flatMap(Array.head),
    Option.map((line) => Schema.Text.make(line))
  )
}
