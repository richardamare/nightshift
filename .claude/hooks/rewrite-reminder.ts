/** Puts the "Changing code" rule from CLAUDE.md beside every code file change, including changes made by a shell command. */
import * as BunShell from "bun"
import * as Schema from "effect/Schema"
import * as Fs from "node:fs/promises"
import * as Os from "node:os"
import * as NodePath from "node:path"

/** The parts of Claude Code's hook input that this hook reads. */
const HookInput = Schema.Struct({
  session_id: Schema.optionalKey(Schema.String),
  tool_input: Schema.optionalKey(Schema.Struct({ file_path: Schema.optionalKey(Schema.String) }))
})

const input = Schema.decodeUnknownSync(HookInput)(await Bun.stdin.json())
const project = process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd()
const marker = NodePath.join(Os.tmpdir(), `nightshift-bash-start-${input.session_id ?? "default"}`)

const isCode = (file: string): boolean => !/\.(md|json|lock)$/.test(file)

const remind = async (event: "PreToolUse" | "PostToolUse", lead: string): Promise<void> => {
  const rules = await Bun.file(NodePath.join(project, "CLAUDE.md")).text()
  const rule = /^## Changing code\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(rules)?.[1]?.trim()
  if (!rule) return
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: `${lead}\n\n${rule}` } }))
}

const modified = async (path: string): Promise<number> => (await Fs.stat(path).catch(() => undefined))?.mtimeMs ?? 0

const changedSince = async (start: number): Promise<ReadonlyArray<string>> => {
  const listed = await BunShell.$`git ls-files -z --cached --others --exclude-standard`.cwd(project).text()
  const files = listed.split("\0").filter((file) => file !== "" && isCode(file))
  const times = await Promise.all(files.map((file) => modified(NodePath.join(project, file))))
  return files.filter((_, index) => (times[index] ?? 0) > start)
}

const mode = Bun.argv[2]
if (mode === "edit") {
  const file = input.tool_input?.file_path
  if (file !== undefined && isCode(file)) {
    await remind("PreToolUse", "Before this edit, apply the rule from CLAUDE.md:")
  }
} else if (mode === "bash-start") {
  await Bun.write(marker, "")
} else if (mode === "bash-end") {
  const start = await modified(marker)
  if (start > 0) {
    const changed = await changedSince(start)
    await Fs.rm(marker, { force: true })
    if (changed.length > 0) {
      await remind(
        "PostToolUse",
        `That command changed these code files: ${changed.join(", ")}. Check each against the rule from CLAUDE.md:`
      )
    }
  }
}
