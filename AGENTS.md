# Nightshift

Nightshift is a server that runs long AI coding work. The repository holds the design, the checks and the start of the command-line program in `apps/cli`. Read [Product](docs/PRODUCT.md), [Design](docs/DESIGN.md) and [Security](docs/SECURITY.md) before you change anything, and keep them true in the same change.

## Changing code

When a requirement changes, **rewrite** every unit the change touches (the function, component or module) as a fresh first draft against the current requirements, then replace the old version with it. Read the whole unit, its callers and its tests first. A patch layered onto code written for an old requirement leaves branches, names and comments that answer questions nobody asks anymore. The next reader cannot tell which parts are still live, and the next patch builds on the dead ones.

- The rewrite reads as if the unit had been written today: names, structure and control flow follow the current requirement and carry no trace of earlier ones.
- Comments are rewritten with the code. Each one states what is true now, so a comment that mentions the old behaviour, the change itself, or "now" and "no longer" is rewritten or deleted.
- Keep the unit's contract (signature, route, schema) unless the requirement changes it. If it changes, update every caller and test in the same change.
- A defect in code whose requirements still hold gets a targeted fix. A rewrite is for a changed requirement.

## Writing code

Write TypeScript the Effect way, with Effect's own modules wherever one fits: `Schema` for every type that crosses a boundary, `Data` and `Schema.TaggedError` for values and typed errors, `Option` and `Array` in place of `null`, `undefined` and hand-rolled loops, `Context.Service` and `Layer` for dependencies, `Config` for settings, `effect/cli` for commands, and `@effect/vitest` for tests.

Import every module as a namespace, `import * as Option from "effect/Option"` and `import * as Writes from "./Writes.ts"`, so each use names where it comes from. The one exception is `@effect/vitest`, whose `describe`, `it`, `assert` and `layer` are imported by name.

In `apps/cli`:

- A file of `src` is imported as `@/folder/File.ts`, from `src` and from the tests: `import * as Run from "@/domain/Run.ts"`. Tests import each other by relative paths.
- Schemas come from one module, `@/lib/Schema.ts`, which is Effect's `Schema` with ours: `Schema.Struct({ brief: Schema.Text })`.
- Each folder of `src` has one job and imports what that job needs. `.oxlintrc.json` enforces it, so `import * as Drizzle from "drizzle-orm"` fails outside `src/store`.

  | Folder            | For                               | May import                                                                                       |
  | ----------------- | --------------------------------- | ------------------------------------------------------------------------------------------------ |
  | `lib`             | helpers that know no Nightshift   | plain data of `effect`, and `lib`; only `Schema.ts` `effect/Schema`, only `Markdown.ts` `marked` |
  | `domain`          | the types and their rules         | plain data of `effect`, `lib` and `domain`                                                       |
  | `store`           | the database                      | anything but `effect/Schema`, `marked` and the root `effect`                                     |
  | the rest of `src` | the API, server, client, commands | what `store` may, without Drizzle and SQL                                                        |

- A name does not repeat its module, and the type a file is about has the file's name: `Run.Run`, `Run.Id`, not `Run.RunId`.
- A structure of the domain is a `Schema.TaggedStruct`, made with its `.make`: `Run.Created.make({ runId, at, brief })`.
- An error that a person can meet says its sentence in its class, as `override get message(): Sentence.Sentence`, and only an error with such a message is printed: `Run.NotFound` says `There is no run abc.` An exporter of traces sends the message, so it holds no path and no text of a brief or message.

Bun runs everything: `bun install`, `bun run <script>` and `bun run <tool>`. Tests run with `bun run test`, which is Vitest on Bun; `bun test` cannot load `@effect/vitest`. `bun x` starts Node for most tools, so do not use it. Write scripts and hooks in TypeScript, never in shell or Python, so that oxfmt, oxlint and `tsc` check them too.

## Language

Code, docs and commits are English and use the terms in the "Words and states" table of [Design](docs/DESIGN.md#words-and-states). Add a term there when you introduce a new one.

This repository is public. Keep names of people, customers and private projects, real conversations and credentials out of it.

## Decisions

A sentence in the docs is **Decided** only after the owner said so. Mark your own proposals **Proposed** and anything nobody has tried **Unchecked**.

## Commits

- Commit subjects follow Conventional Commits. lefthook's `commit-msg` hook checks local commits and the `pr-title` workflow checks PR titles, both with `commitlint.config.ts`. That file holds the allowed scopes, so add a scope there before you first use it.
- `master` accepts only squash merges of pull requests. The PR title becomes the commit subject, so write the title as the commit.
- Write every PR body from `.github/PULL_REQUEST_TEMPLATE.md`: keep each heading, fill every section by its guidance comment, then delete the comments. `gh pr create --body` skips the template that GitHub's web form applies, so a body written from memory drops it, and the body becomes the squash commit's message, so a comment left in it lands in `git log`.
- Tick every checkbox in the PR body before the merge. A check you cannot run until after the merge goes in a PR comment instead: the squash commit freezes the body in `git log`, so a `- [ ]` left there stays unticked forever, while a comment can still be edited.
- Keep your PR comments current. When a check passes or its result changes, edit the comment that holds it (`gh pr comment --edit-last`, or `gh api --method PATCH repos/{owner}/{repo}/issues/comments/<id>`) rather than posting a new one under it, so the reader does not meet the stale state first.
- `scripts/setup-github.ts` defines the repository's settings, labels and ruleset. Change a setting in the script and rerun `bun run setup:github`, so the script keeps matching the live repository.
- Issues are off in this repository. Bring findings to the owner in chat or in a PR comment.
