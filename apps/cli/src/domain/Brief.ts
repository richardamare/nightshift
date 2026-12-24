/** A brief is the text that asks for a run. It is accepted when each required section has text. */
import * as Array from "effect/Array"
import * as Brand from "effect/Brand"
import * as Option from "effect/Option"
import * as Result from "effect/Result"
import * as Markdown from "@/lib/Markdown.ts"
import * as Schema from "@/lib/Schema.ts"

const requiredSections = ["Goal", "Done when"] as const

/** Every section a brief can name. */
const sections = [...requiredSections, "Owner said", "Read first", "Limits", "Report"] as const

const RequiredSection = Schema.Literals(requiredSections)

/** A brief that was accepted. `accept` makes one, and so does reading one that was stored. */
export const Brief = Schema.Text.pipe(Schema.brand("Brief"))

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

const accepted = Brand.nominal<Brief>()

/** The text as a brief when every required section has text, or else what is wrong with each one that has none. */
export const accept = (text: Schema.Text): Result.Result<Brief, BriefIncomplete> => {
  const linesUnder = Markdown.sections(text, sections)
  const problems = requiredSections.flatMap((section): ReadonlyArray<SectionProblem> =>
    Option.match(linesUnder(section), {
      onNone: () => [SectionProblem.cases.SectionMissing.make({ section })],
      onSome: (lines) => (lines.length === 0 ? [SectionProblem.cases.SectionEmpty.make({ section })] : [])
    })
  )
  return Array.match(problems, {
    onEmpty: () => Result.succeed(accepted(text)),
    onNonEmpty: (found) => Result.fail(new BriefIncomplete({ problems: found }))
  })
}

/** The first line under `Goal` that says something. A stored brief is not checked again when it is read, so it may have none. */
export const goal = (brief: Brief): Option.Option<Schema.Text> =>
  Markdown.sections(
    brief,
    sections
  )("Goal").pipe(
    Option.flatMap(Array.head),
    Option.map((line) => Schema.Text.make(line))
  )
