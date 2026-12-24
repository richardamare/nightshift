import { pipe } from "effect/Function" // expect: nightshift(namespace-import)
import type { Option } from "effect/Option" // expect: nightshift(namespace-import)
import Package from "../package.json" // expect: nightshift(namespace-import)
import "effect/Effect" // expect: nightshift(namespace-import), import(no-unassigned-import)
import {} from "effect/Array" // expect: nightshift(namespace-import), import(no-empty-named-blocks), unicorn(require-module-specifiers)

export { flow } from "effect/Function" // expect: nightshift(namespace-import)
export * from "effect/Option" // expect: nightshift(namespace-import)
export type { Result } from "effect/Result" // expect: nightshift(namespace-import)
export * as Chunk from "effect/Chunk" // expect: nightshift(namespace-import)

export const lazy = () => import("effect/Effect") // expect: nightshift(namespace-import)
export type Inline = import("effect/Option").Option<string> // expect: nightshift(namespace-import), typescript(consistent-type-imports)
export type Whole = typeof import("effect/Effect") // expect: nightshift(namespace-import), typescript(consistent-type-imports)

export const used = [pipe, Package]
export type Used = Option<string>
