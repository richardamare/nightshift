/** A tracer for a test, which keeps every span that is made under it, and what a test reads from the spans. */
import * as Cause from "effect/Cause"
import * as Exit from "effect/Exit"
import * as Tracer from "effect/Tracer"

/** How a span ended, or success for one that has not. */
const exitOf = (span: Tracer.NativeSpan): Exit.Exit<unknown, unknown> =>
  "exit" in span.status ? span.status.exit : Exit.void

/**
 * What an exporter would take from a span that is not cut: its name, attributes and events, and of a failure the name,
 * message and stack.
 * The fields of an error stay behind, and so does the value of an effect that succeeded.
 */
export const exported = (span: Tracer.NativeSpan) => {
  const exit = exitOf(span)
  const failures = Exit.isFailure(exit) ? Cause.prettyErrors(exit.cause, { includeCauseInStack: true }) : []
  const taken = failures.map(({ name, message, stack }) => [name, message, stack])
  return [span.name, [...span.attributes], span.events, taken]
}

/** All that a span holds, the fields of the errors that ended it included. */
export const whole = (span: Tracer.NativeSpan) => {
  const exit = exitOf(span)
  return [exported(span), Exit.isFailure(exit) ? exit.cause : []]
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
