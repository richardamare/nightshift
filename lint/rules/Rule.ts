/** The types of an oxlint rule. oxlint exports them only as parts of its RuleTester. */
import type * as Oxlint from "oxlint/plugins-dev"

export type Rule = Parameters<Oxlint.RuleTester["run"]>[1]
type Context = Parameters<NonNullable<Rule["create"]>>[0]
export type Node = NonNullable<Parameters<Context["report"]>[0]["node"]>
type Visitors = ReturnType<NonNullable<Rule["create"]>>
/** Any node of the syntax tree, as a rule reaches it through a parent. */
export type AnyNode = Parameters<NonNullable<Visitors["MetaProperty"]>>[0]["parent"]
