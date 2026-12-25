# Nightshift

Nightshift is a server that runs long AI coding work. The repository holds the design, the checks and the `nightshift` program in `apps/cli`, a server that keeps briefs and messages with the commands that use it, and in `observability` the containers that show its traces. The rest of the design is not built. Read [Product](docs/PRODUCT.md), [Design](docs/DESIGN.md) and [Security](docs/SECURITY.md) before you change anything, and keep them true in the same change.

## Changing code

When a requirement changes, **rewrite** every unit the change touches (the function, component or module) as a fresh first draft against the current requirements, then replace the old version with it. Read the whole unit, its callers and its tests first. A patch layered onto code written for an old requirement leaves branches, names and comments that answer questions nobody asks anymore. The next reader cannot tell which parts are still live, and the next patch builds on the dead ones.

- The rewrite reads as if the unit had been written today: names, structure and control flow follow the current requirement and carry no trace of earlier ones.
- Comments are rewritten with the code. Each one states what is true now, so a comment that mentions the old behaviour, the change itself, or "now" and "no longer" is rewritten or deleted.
- Keep the unit's contract (signature, route, schema) unless the requirement changes it. If it changes, update every caller and test in the same change.
- A defect in code whose requirements still hold gets a targeted fix. A rewrite is for a changed requirement.

## Writing code

Write TypeScript the Effect way, with Effect's own modules wherever one fits: `Schema` for every type that crosses a boundary, `Data` and `Schema.TaggedError` for values and typed errors, `Option` and `Array` in place of `null`, `undefined` and hand-rolled loops, `Context.Service` and `Layer` for dependencies, `Config` for settings, `effect/cli` for commands, and `@effect/vitest` for tests.

In `apps/cli`:

- Only `main.ts` stands directly in `src`. Each folder has one job:

  | Folder      | Holds                                                            |
  | ----------- | ---------------------------------------------------------------- |
  | `lib`       | helpers that know no Nightshift                                  |
  | `domain`    | the brief, the message, the run and its events, with their rules |
  | `store`     | the database file, its table, and what saves and reads runs      |
  | `api`       | the endpoints and their statuses, shared by server and client    |
  | `server`    | the HTTP server, its guard and a function for each endpoint      |
  | `client`    | the typed client, and what can go wrong on the way to the server |
  | `commands`  | `serve` and `run`, and reading what a command is given           |
  | `settings`  | what the environment sets, and the data folder                   |
  | `failure`   | the failure that nobody foresaw, and the file its cause goes to  |
  | `telemetry` | what leaves the program about its work                           |

- A change of `src/store/EventsTable.ts` gets its migration from `bun run migrations:new` in `apps/cli`. A merged migration is never edited.
- A name does not repeat its module, and the type a file is about has the file's name: `Run.Run`, `Run.Id`, not `Run.RunId`.
- A structure of the domain is a `Schema.TaggedStruct`, made with its `.make`: `Run.Created.make({ runId, at, brief, goal })`.
- An error that a person can meet says its sentence in its class, as `override get message(): Sentence.Sentence`, and only an error with such a message is printed: `Run.NotFound` says `There is no run 7.` The message names no path and no text of a brief or message, because it is printed and can be logged. It is not sent: of a failure, only its tag or name leaves the program, so those are fixed words.
- What leaves the program about its work is what `telemetry/Cut.ts` lets through. Names of spans and log messages are fixed words of the code, a value goes into an annotation, and an annotation that is sent has its key in that file's list and holds no path and no text of a brief or message.

Bun runs everything: `bun install`, `bun run <script>` and `bun run <tool>`. Tests run with `bun run test`, which is Vitest on Bun; `bun test` cannot load `@effect/vitest`. `bun x` starts Node for most tools, so do not use it. Write scripts and hooks in TypeScript, never in shell or Python, so that oxfmt, oxlint and `tsc` check them too.

## Checks

`bun run check` runs the format check, the lint, the unused code check, the type check and the tests, as CI does. It needs no containers. What code may not do is a rule of that check: `.oxlintrc.json` lists the rules and what each folder may import, `lint/` holds our own rules and the check of disable comments, and `lint/fixtures` has refused and accepted examples. A disable comment names its rule and gives a reason:

```ts
// oxlint-disable-next-line <rule> -- <reason>
```

`@ts-nocheck` and `@effect-diagnostics` comments are refused.

## Traces on this computer

`bun run traces:start` starts Jaeger, Prometheus and Grafana from `observability/` with `scripts/traces.ts`, `bun run traces:stop` stops them and keeps their data, and `bun run traces:remove` deletes it. The containers and the data belong to the project `nightshift-traces`, so every clone shares them. To try a change without touching that data, set `COMPOSE_PROJECT_NAME` to a name that starts with `nightshift-`. [Design](docs/DESIGN.md#traces) says what leaves the program.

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
