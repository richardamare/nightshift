# Design

This document explains how Nightshift is meant to work and why. Unless a sentence says **Decided**, read it as **Proposed**. [Product](PRODUCT.md) covers the reasons for building it, and [Security](SECURITY.md) covers what protects the code.

## Three parts

| Part       | Runs on                        | Job                                                                                                                         |
| ---------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| **Server** | one computer that is always on | Owns all state. Decides what may run next, counts limits, holds the gates, and merges.                                      |
| **Runner** | each person's computer         | Connects out to the server, takes work, starts agents through T3 Code, runs checks, and reports results.                    |
| **Lead**   | an agent conversation          | Talks to the owner, writes the plan and the unit specs, and answers questions from agents. It does not start agents itself. |

The split puts each decision where it can be trusted. The server decides what can be checked by rule. The lead decides what needs judgement, such as how to cut the work. A person decides what cannot be undone.

**Decided:** TypeScript, Bun, and Effect 4. T3 Code starts the agents. The server is a separate application and does not change T3 Code.

## Words and states

| Thing    | What it is                                     | States                                                                  |
| -------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| Run      | one goal in one project                        | draft → auditing → plan_gate → active ⇄ waiting → done, or cancelled    |
| Part     | a group of units that becomes one pull request | pending → building → reviewing → proving → pr_open → merged, or dropped |
| Unit     | one small change with its own spec             | draft → ready → running ⇄ blocked → integrated, or dropped              |
| Step     | one stage of a unit or part                    | pending → running → passed, failed, or skipped                          |
| Attempt  | one agent working on one step                  | live → result, question, failed, lost, or cancelled                     |
| Gate     | a decision only a person can make              | open → approved or returned                                             |
| Question | something an agent could not decide            | open → answered or withdrawn                                            |

These rules hold in every state:

- A step has at most one live attempt.
- **Failed** means that the agent did not manage. **Lost** means that the machine went away. A lost attempt does not count against the unit.
- When the server cannot reach T3 Code, the agent may still be alive. The step stays held until its runner knows.
- Rework adds a new step. It never rewrites an old one.
- An approval belongs to one commit. A new commit needs a new approval.
- A gate never approves itself because time passed.
- An agent that changed nothing cannot pass a step that needs a change.

## The path of a change

1. **Plan.** The lead writes the brief, the parts, and a spec for each unit. It proposes a level.
2. **Audit.** Another agent checks the plan against the real code.
3. **Approve the plan.** The project says whether this happens for every run or only for critical ones.
4. **Build.** Each unit goes through implement, review, fix, and verify again. Units that do not depend on each other run side by side.
5. **Review the part.** Two reviewers read the whole pull request, one for bugs and one for abuse.
6. **Prove.** The feature is used in the running application.
7. **Merge.** The server merges the reviewed commit after CI passes and a person approves.

Reviewers get the spec and the diff. They do not get the author's explanation, because it steers them. A fix goes back to the conversation that wrote the change, because that agent already knows the code.

### Levels

| Level    | Reviewers of a unit                | Extra                                                           |
| -------- | ---------------------------------- | --------------------------------------------------------------- |
| small    | verifier                           | skips the plan audit and the review of the part                 |
| standard | verifier                           | the full path                                                   |
| critical | verifier, architect, and adversary | the owner of the sensitive area approves the plan and the merge |

The lead proposes a level. The server can raise it when the diff touches a sensitive area. Nothing lowers it.

## Proving a feature in the browser

**Decided:** Nightshift starts the whole application and tests the change like a person would, preferably with Playwright. **Unchecked:** nobody has tried the procedure below.

1. The runner starts its own copy of the application with its own ports and database.
2. An agent uses the new feature in the browser and saves its steps as a Playwright scenario.
3. The runner plays the scenario on the old version. It must fail at the check of the new behaviour. A failure to start does not count.
4. The runner plays it three times on the new version. All three must pass.
5. The runner plays all older scenarios on the new version. They must pass.
6. The runner stores the video, trace, and screenshots with the commit, and stops the application even after a failure.

The runner plays the scenarios because the agent that wrote the change should not report its own success. A change with no new behaviour, such as a refactoring, skips steps 2 to 4.

Two things usually block this kind of test at night: a sign-in that needs a person, and a model that answers differently each time. The local copy therefore uses test accounts from a stand-in sign-in service and a model with scripted answers. Real sign-in and a real model are tested separately before a release.

## Configuration

**Decided:** configuration is YAML, in English, shared by the team. The keys and file layout below are proposed.

The team has one Git repository:

```text
workflows/feature.yaml
roles/reviewer.md
releases/1.0.0.md
```

Each project has a small folder:

```text
.nightshift/project.yaml      which workflow version, which commands
.nightshift/sensitive.yaml    which code needs more care
.nightshift/verify.yaml       how to start, prove, and stop the application
```

A project file can be this short:

```yaml
extends: team/feature@1.0.0
repository: { remote: git.example.com/shop/orders, base: master }
checks:
  quick: pnpm run check
  full: pnpm test
host_checks: required
max_units_at_once: 2
resources:
  local_stack: machine # one at a time on each computer
  deploy: project # one at a time in the whole project
```

The team workflow says what agents may do:

```yaml
name: feature
version: 1.0.0
permissions:
  alone: [write_code, write_tests, fix_findings, open_draft_pull_request]
  ask_lead: [change_scope, add_dependency, change_public_contract]
  ask_approver: [change_schema, deploy, release, delete_data, spend_money, message_people, break_compatibility]
  never: [print_secrets]
  anything_else: ask_lead
escalate: [lead, approver]
locked: [permissions.never, permissions.ask_approver]
```

[Security](SECURITY.md#sensitive-code) shows the file for sensitive code.

### Rules for sharing

- A project names an exact version. It takes a new version through a reviewed change in its own repository.
- A run saves its complete configuration when it starts. Later releases do not touch it.
- Sensitive areas are the exception. The server reads them from the current base branch, so a team can tighten them for a run in progress.
- A project can fill in declared parameters and make permissions stricter. It cannot remove a gate, a review, or a locked entry.
- The server refuses unknown keys and rules that nothing can enforce or check. A misspelled rule must not look like a working one.

## Storage and API

The server keeps everything in one SQLite database. The tables fall into five groups:

| Group               | Tables                                                                               |
| ------------------- | ------------------------------------------------------------------------------------ |
| People              | `people`, `devices`, `teams`, `memberships`, `owner_groups`                          |
| Setup               | `projects`, `releases`, `runners`                                                    |
| Work                | `runs`, `parts`, `units`, `unit_deps`, `steps`, `attempts`, `holds`, `pull_requests` |
| Decisions and proof | `gates`, `questions`, `findings`, `evidence`, `touched_areas`                        |
| Memory              | `notes`, `knowledge`, `events`                                                       |

`events` only grows. It answers who did what, when, and why.

The API is typed with Effect HttpApi. People, leads, and runners have separate tokens with separate rights. [Security](SECURITY.md#who-may-do-what) lists them. An agent has no token. It answers through the result of its T3 Code run.

## Choices and reasons

**A server, not a skill or a script.** A skill lives inside one conversation and ends with it. It also cannot refuse a merge. **Decided.**

**SQLite.** There is one server process, so counting the limits and taking the next unit fit in one transaction. Two runners cannot both take the last slot. The database is one file to back up. PostgreSQL becomes the better choice when a second server process is needed.

**Our own state machine, not `effect/workflow`.** In a trial on version 4.2.2, a run waiting at a gate picked up a newer workflow definition after an update. That breaks the rule that a run keeps its configuration. The modules are also marked unstable, and we would still need our own tables for everything people see.

**Runners connect out.** Laptops change networks and sleep. The server never needs to reach into one, and each subscription login stays on its owner's computer.

**The server publishes, agents do not.** An agent works in a clone without a remote. The runner pushes from a separate copy after the server allows it.

## Where the ideas come from

- The way of working comes from daily use of the third-party `durable-tasks` plugin. Nightshift takes only the process. No licence file was found in that repository, so do not copy its code or prompts.
- Warp's public factory specification inspired versioned workflows, stages with conditions, named parameters, and batched questions. Nightshift differs in one main point: its gates are enforced by the server, and a project cannot remove them.

## Build order

Each unit can be proven alone. The proofs A to D are in [Product](PRODUCT.md#when-the-first-version-is-done).

| #   | Unit                                                               | Proven by                                                            |
| --- | ------------------------------------------------------------------ | -------------------------------------------------------------------- |
| 1   | **Core**: tables, allowed moves, API, events, and a pretend runner | every allowed and refused move, and a restart in the middle of a run |
| 2   | **Runner**: clones, branches, T3 Code                              | proof B with pretend agents                                          |
| 3   | **Configuration**: team repository, versions, parameters, locks    | the configuration half of proof D                                    |
| 4   | **Parallel work and limits**                                       | proof A with pretend agents                                          |
| 5   | **People, sensitive areas, and gates**                             | proof C, and the rest of proof D                                     |
| 6   | **Browser proof**                                                  | a small application where a broken feature is refused                |
| 7   | **Pull requests**: open, watch, merge                              | a pretend Git host, then a private test repository                   |
| 8   | **Lead commands, waiting list, and notifications**                 | proofs A to D with real agents on two computers                      |

For every rule that protects something, a test removes the rule once and must fail.

## What could sink this

1. **T3 Code may not do what we need.** Unchecked: running an agent in a folder we choose, continuing its conversation, cancelling it, and telling a usage limit from a failure. Unit 2 starts with this check, because a no changes the runner's design.
2. **It is a lot of work before it helps.** In this order, daily work gets better only after unit 8. The current way of working stays in use until then. A smaller first version that reaches the owner sooner would be a better order, and it depends on which part of the day should improve first.
3. **Paths miss some risk.** A change can break sign-in without touching a sign-in file. Only a reviewer catches that.
