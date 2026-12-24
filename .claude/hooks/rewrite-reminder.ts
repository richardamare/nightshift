/** Puts the "Changing code" rule from CLAUDE.md beside every code file change, including changes made by a shell command. */
import { rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { $ } from "bun"

type HookInput = { readonly session_id?: string; readonly tool_input?: { readonly file_path?: string } }

const input: HookInput = await Bun.stdin.json()
const project = process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd()
const marker = join(tmpdir(), `nightshift-bash-start-${input.session_id ?? "default"}`)

const isCode = (file: string): boolean => !/\.(md|json|lock)$/.test(file)

const remind = async (event: "PreToolUse" | "PostToolUse", lead: string): Promise<void> => {
  const rules = await Bun.file(join(project, "CLAUDE.md")).text()
  const rule = /^## Changing code\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(rules)?.[1]?.trim()
  if (!rule) return
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: `${lead}\n\n${rule}` } }))
}

const modified = async (path: string): Promise<number> => (await stat(path).catch(() => undefined))?.mtimeMs ?? 0

const changedSince = async (start: number): Promise<ReadonlyArray<string>> => {
  const listed = await $`git ls-files -z --cached --others --exclude-standard`.cwd(project).text()
  const files = listed.split("\0").filter((file) => file !== "" && isCode(file))
  const times = await Promise.all(files.map((file) => modified(join(project, file))))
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
    await rm(marker, { force: true })
    if (changed.length > 0) {
      await remind(
        "PostToolUse",
        `That command changed these code files: ${changed.join(", ")}. Check each against the rule from CLAUDE.md:`
      )
    }
  }
}
