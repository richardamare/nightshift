# Nightshift

Nightshift is a server that runs long AI coding work from a plan to a merged pull request. You agree on the plan and answer the questions that need a person. The server keeps the work moving between those moments, across several projects and computers, and nothing is lost when an agent, a laptop, or the server itself stops.

**Status: early.** The repository holds the design, the checks and a `nightshift` program. `bun run nightshift serve` starts a server that keeps briefs and messages and answers over HTTP on your own computer, and `bun run nightshift run` sends them to it and reads them back. Nothing else described here runs.

## How work moves

1. You describe what you want to the lead, the main agent you talk to. It writes the plan and splits it into small units.
2. The server gives units to agents on your computers. Independent units run side by side.
3. Other agents review each unit without seeing the author's explanation. Problems go back to the author.
4. Nightshift starts the whole application, uses the new feature in a browser, and saves a recording.
5. A person approves the merge. Changes in sensitive code wait for the owner of that code.

A team shares one set of workflows and rules. Each project uses an exact version of them and adds its own commands and sensitive areas.

## Documents

| Read                         | To find out                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| [Product](docs/PRODUCT.md)   | who it is for, what changes in a working day, what is in the first version, and what is undecided |
| [Design](docs/DESIGN.md)     | the parts, states, configuration, browser proof, and build order                                  |
| [Security](docs/SECURITY.md) | what the server enforces, what is only an instruction to an agent, and the known gaps             |

The documents mark each statement that matters as one of these:

- **Decided**: the owner of the project said so.
- **Proposed**: the current plan, open to change.
- **Unchecked**: an assumption that nobody has tried yet.

## Work on it

Install [Bun](https://bun.sh), then run `bun install` once. It also sets up the Git hooks. `bun run check` runs the same checks as CI. [AGENTS.md](AGENTS.md) holds the rules for changes.
