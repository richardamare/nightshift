/**
 * What leaves the program about its work. A span that is sent holds its names as they were given, the attributes below
 * and, of a failure, its type alone: no message, stack or value, and no link. A name is not cut, so the names of spans
 * and log messages have to be fixed words.
 */
import * as Array from "effect/Array"
import * as Cause from "effect/Cause"
import type * as Context from "effect/Context"
import * as Exit from "effect/Exit"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Tracer from "effect/Tracer"

/**
 * The attributes of a span, and of an event of one, that are sent. `server.address` is not one, because on the span of
 * the server it is the `Host` header as it was sent.
 */
const kept: ReadonlySet<string> = new Set([
  "byteSize",
  "runId",
  "sections",
  "messageCount",
  "reason",
  "http.request.method",
  "http.response.status_code",
  "http.route",
  "url.template",
  "error.type",
  "db.system.name",
  "db.operation.name",
  "db.query.text",
  "effect.sql.method",
  "effect.logLevel"
])

const stringAt = (value: unknown, key: string): Option.Option<string> =>
  Predicate.hasProperty(value, key) ? Option.liftPredicate(value[key], Predicate.isString) : Option.none()

/** The tag of an error, or its name, or `Unknown` for what has neither as a string. */
const typeOf = (error: unknown): string =>
  stringAt(error, "_tag").pipe(
    Option.orElse(() => stringAt(error, "name")),
    Option.getOrElse(() => "Unknown")
  )

/** An error that says the type of another and nothing else of it. */
const typeAlone = (error: unknown): Error => {
  const type = typeOf(error)
  const alone = new Error(type)
  alone.name = type
  alone.stack = ""
  return alone
}

// Each reason is made anew, because the annotations of one that is kept put paths into an empty stack.
const cutReason = <E>(reason: Cause.Reason<E>): Cause.Reason<Error> => {
  if (Cause.isInterruptReason(reason)) return Cause.makeInterruptReason(reason.fiberId)
  return Cause.isFailReason(reason)
    ? Cause.makeFailReason(typeAlone(reason.error))
    : Cause.makeDieReason(typeAlone(reason.defect))
}

const cutExit = (exit: Exit.Exit<unknown, unknown>): Exit.Exit<void, Error> =>
  Exit.match(exit, {
    onSuccess: () => Exit.void,
    onFailure: (cause) => Exit.failCause(Cause.fromReasons(Array.map(cause.reasons, cutReason)))
  })

/** A span of another tracer, which is given only what may leave. What is read from it is what that span holds. */
class CutSpan implements Tracer.Span {
  readonly _tag = "Span"
  readonly links: ReadonlyArray<Tracer.SpanLink> = []
  private readonly inner: Tracer.Span

  constructor(inner: Tracer.Span) {
    this.inner = inner
  }

  get name(): string {
    return this.inner.name
  }
  get spanId(): string {
    return this.inner.spanId
  }
  get traceId(): string {
    return this.inner.traceId
  }
  get parent(): Option.Option<Tracer.AnySpan> {
    return this.inner.parent
  }
  get annotations(): Context.Context<never> {
    return this.inner.annotations
  }
  get status(): Tracer.SpanStatus {
    return this.inner.status
  }
  get attributes(): ReadonlyMap<string, unknown> {
    return this.inner.attributes
  }
  get sampled(): boolean {
    return this.inner.sampled
  }
  get kind(): Tracer.SpanKind {
    return this.inner.kind
  }

  end(endTime: bigint, exit: Exit.Exit<unknown, unknown>): void {
    this.inner.end(endTime, cutExit(exit))
  }

  attribute(key: string, value: unknown): void {
    if (kept.has(key)) this.inner.attribute(key, value)
  }

  event(name: string, startTime: bigint, attributes: Record<string, unknown> = {}): void {
    const sent = Object.fromEntries(Object.entries(attributes).filter(([key]) => kept.has(key)))
    this.inner.event(name, startTime, sent)
  }

  addLinks(): void {}
}

/**
 * The tracer whose spans are those of this one, cut to what may leave. It has to be the outermost, so that every tracer
 * that sends is given spans that are cut already.
 */
export const tracer = (inner: Tracer.Tracer): Tracer.Tracer =>
  Tracer.make({ span: (options) => new CutSpan(inner.span({ ...options, links: [] })) })
