/**
 * A guidance comment left in a PR body becomes part of the squash commit message, so the stored body is checked after
 * each write.
 */
import * as BunShell from "bun"
import * as Schema from "effect/Schema"

/** The parts of Claude Code's hook input that this hook reads. */
const HookInput = Schema.Struct({
  tool_input: Schema.optionalKey(Schema.Struct({ command: Schema.optionalKey(Schema.String) })),
  tool_response: Schema.optionalKey(Schema.Unknown)
})

const input = Schema.decodeUnknownSync(HookInput)(await Bun.stdin.json())
const template = Bun.file(`${process.env["CLAUDE_PROJECT_DIR"]}/.github/PULL_REQUEST_TEMPLATE.md`)

const before = (text: string) => ({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    additionalContext: `Write the PR body from .github/PULL_REQUEST_TEMPLATE.md: keep every heading, fill every section by its guidance comment, then delete the comments. Tick every checkbox; a check that can run only after the merge goes in a PR comment you edit once it passes.\n\n${text}`
  }
})

const after = async (text: string) => {
  const url = JSON.stringify(input.tool_response ?? "")
    .match(/https:\/\/github\.com\/[^/\s"]+\/[^/\s"]+\/pull\/\d+/g)
    ?.at(-1)
  if (url === undefined) return undefined

  const body = (await BunShell.$`gh pr view ${url} --json body --jq .body`.text()).replaceAll("\r", "")
  const lines = new Set(body.split("\n"))
  const problems = text
    .split("\n")
    .filter((line) => line.startsWith("## ") && !lines.has(line))
    .map((heading) => `the heading "${heading}" is missing`)
  if (body.includes("<!--")) problems.push("guidance comments are still in it")
  if (problems.length === 0) return undefined

  return {
    decision: "block",
    reason: `The body of ${url} does not follow .github/PULL_REQUEST_TEMPLATE.md: ${problems.join("; ")}. Fix it with gh pr edit --body.`
  }
}

if (/gh\s+pr\s+(create|edit)/.test(input.tool_input?.command ?? "") && (await template.exists())) {
  const text = await template.text()
  const output = Bun.argv[2] === "before" ? before(text) : await after(text)
  if (output !== undefined) console.log(JSON.stringify(output))
}
