/** A tracer for a test, which keeps every span that is made under it, and what a test reads from the spans. */
import * as Cause from "effect/Cause"
import * as Exit from "effect/Exit"
import * as Tracer from "effect/Tracer"

/** How a span ended, or success for one that has not. */
export const exitOf = (span: Tracer.NativeSpan): Exit.Exit<unknown, unknown> =>
  "exit" in span.status ? span.status.exit : Exit.void

/** What an exporter could take from a span. The value of an effect that succeeded is not part of it. */
export const exported = (span: Tracer.NativeSpan) => {
  const exit = exitOf(span)
  const failure = Exit.isFailure(exit)
    ? [exit.cause, Cause.prettyErrors(exit.cause, { includeCauseInStack: true })]
    : []
  return [span.name, [...span.attributes], span.events, failure]
}

/**
 * Every string that a value holds, however deep: the messages, stacks and causes of errors and the fields that only
 * their objects have.
 */
export const stringsIn = (value: unknown, seen = new Set<object>()): ReadonlyArray<string> => {
  if (typeof value !== "object" || value === null) return [String(value)]
  if (seen.has(value)) return []
  seen.add(value)
  const held = [
    ...Object.getOwnPropertyNames(value).map((name): unknown => Reflect.get(value, name)),
    // A message can be a getter of the class, which the object does not list.
    ...(value instanceof Error ? [value.message, value.stack] : [])
  ]
  return held.flatMap((inside) => stringsIn(inside, seen))
}

export const recording = () => {
  const spans: Array<Tracer.NativeSpan> = []
  const tracer = Tracer.make({
    span: (options) => {
      const span = new Tracer.NativeSpan(options)
      spans.push(span)
      return span
    }
  })
  const attributesOf = (name: string) =>
    spans.filter((span) => span.name === name).map((span) => Object.fromEntries(span.attributes))
  return { spans, tracer, attributesOf }
}
