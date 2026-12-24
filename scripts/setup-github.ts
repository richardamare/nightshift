/**
 * Creates the public GitHub repository if it is missing and applies its settings, security features, labels and the
 * master ruleset. Safe to rerun: every step converges on the state below.
 *
 * Usage: bun run setup:github <owner/name>
 */
import * as BunShell from "bun"
import * as Schema from "effect/Schema"

type Method = "GET" | "PATCH" | "POST" | "PUT"

/** What the script reads of a label or a ruleset in GitHub's answer. */
const Named = Schema.Struct({ id: Schema.Int, name: Schema.String })
const decodeNamedList = Schema.decodeUnknownSync(Schema.Array(Named))

const settings = {
  visibility: "public",
  has_issues: false,
  has_pull_requests: true,
  pull_request_creation_policy: "collaborators_only",
  has_wiki: false,
  has_projects: false,
  has_discussions: false,
  allow_squash_merge: true,
  allow_merge_commit: false,
  allow_rebase_merge: false,
  squash_merge_commit_title: "PR_TITLE",
  squash_merge_commit_message: "PR_BODY",
  allow_auto_merge: true,
  delete_branch_on_merge: true,
  allow_update_branch: true,
  web_commit_signoff_required: false
}

const security = {
  security_and_analysis: {
    secret_scanning: { status: "enabled" },
    secret_scanning_push_protection: { status: "enabled" }
  }
}

const labels = [
  { name: "feature", color: "0e8a16", description: "A new capability" },
  { name: "bug", color: "d73a4a", description: "Something is broken" },
  { name: "tech-debt", color: "c2e0c6", description: "Refactor, cleanup or tooling" },
  { name: "dependencies", color: "0366d6", description: "Dependency update" },
  { name: "blocked", color: "e99695", description: "Waiting on a decision or an outside dependency" }
]

// No bypass actors: agents act as the owner's admin account, so an admin bypass would let them push straight to master.
// Zero required approvals, because GitHub forbids approving your own pull request.
const ruleset = {
  name: "master",
  target: "branch",
  enforcement: "active",
  conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
  bypass_actors: [],
  rules: [
    { type: "deletion" },
    { type: "non_fast_forward" },
    { type: "required_linear_history" },
    {
      type: "pull_request",
      parameters: {
        required_approving_review_count: 0,
        dismiss_stale_reviews_on_push: false,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_review_thread_resolution: false,
        allowed_merge_methods: ["squash"]
      }
    },
    {
      type: "required_status_checks",
      parameters: {
        strict_required_status_checks_policy: false,
        required_status_checks: [{ context: "check" }, { context: "commitlint" }]
      }
    }
  ]
}

const repo = Bun.argv[2]
if (repo === undefined || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
  console.error("Usage: bun run setup:github <owner/name>")
  process.exit(1)
}

const send = async (method: Method, path: string, body?: object): Promise<void> => {
  const target = `repos/${repo}${path}`
  if (body === undefined) await BunShell.$`gh api --method ${method} ${target}`.quiet()
  else await BunShell.$`gh api --method ${method} ${target} --input - < ${new Response(JSON.stringify(body))}`.quiet()
}

const list = async (path: string) => decodeNamedList(await BunShell.$`gh api ${`repos/${repo}${path}`}`.json())

const ensureRepository = async (): Promise<void> => {
  if ((await BunShell.$`gh repo view ${repo}`.quiet().nothrow()).exitCode !== 0)
    await BunShell.$`gh repo create ${repo} --public`
  if ((await BunShell.$`git remote get-url origin`.quiet().nothrow()).exitCode !== 0) {
    await BunShell.$`git remote add origin ${`https://github.com/${repo}.git`}`
  }
}

const applySettings = async (): Promise<void> => {
  await send("PATCH", "", settings)
  await send("PUT", "/actions/permissions/workflow", {
    default_workflow_permissions: "read",
    can_approve_pull_request_reviews: false
  })
}

const applySecurity = async (): Promise<void> => {
  await send("PUT", "/vulnerability-alerts")
  await send("PUT", "/automated-security-fixes")
  await send("PATCH", "", security)
}

const applyLabels = async (): Promise<void> => {
  const wanted = new Set(labels.map((label) => label.name))
  const unwanted = (await list("/labels?per_page=100")).filter((label) => !wanted.has(label.name))
  await Promise.all([
    ...unwanted.map(({ name }) => BunShell.$`gh label delete ${name} --repo ${repo} --yes`.quiet()),
    ...labels.map(({ name, color, description }) =>
      BunShell.$`gh label create ${name} --repo ${repo} --color ${color} --description ${description} --force`.quiet()
    )
  ])
}

const applyRuleset = async (): Promise<void> => {
  const existing = (await list("/rulesets")).find((candidate) => candidate.name === ruleset.name)
  if (existing === undefined) await send("POST", "/rulesets", ruleset)
  else await send("PUT", `/rulesets/${existing.id}`, ruleset)
}

const steps = [
  ["Repository", ensureRepository],
  ["Settings", applySettings],
  ["Security features", applySecurity],
  ["Labels", applyLabels],
  ["Ruleset", applyRuleset]
] as const

for (const [title, apply] of steps) {
  console.log(`==> ${title}`)
  try {
    // Each step builds on the one before it.
    await apply()
  } catch (error) {
    console.error(error instanceof BunShell.$.ShellError ? error.stderr.toString() : error)
    process.exit(1)
  }
}
console.log(`==> Done: https://github.com/${repo}`)
