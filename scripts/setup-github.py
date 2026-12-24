#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.13"
# dependencies = []
# ///
"""Create the public GitHub repository if it is missing and apply its settings, security features, labels and the master
ruleset. Safe to rerun: every step converges on the state below.

Usage: scripts/setup-github.py <owner/name>
"""

import json
import subprocess
import sys

if len(sys.argv) != 2:
    sys.exit(__doc__)
REPO = sys.argv[1]

SETTINGS = {
    "visibility": "public",
    "has_issues": False,
    "has_pull_requests": True,
    "pull_request_creation_policy": "collaborators_only",
    "has_wiki": False,
    "has_projects": False,
    "has_discussions": False,
    "allow_squash_merge": True,
    "allow_merge_commit": False,
    "allow_rebase_merge": False,
    "squash_merge_commit_title": "PR_TITLE",
    "squash_merge_commit_message": "PR_BODY",
    "allow_auto_merge": True,
    "delete_branch_on_merge": True,
    "allow_update_branch": True,
    "web_commit_signoff_required": False,
}

LABELS = {
    "feature": ("0e8a16", "A new capability"),
    "bug": ("d73a4a", "Something is broken"),
    "tech-debt": ("c2e0c6", "Refactor, cleanup or tooling"),
    "dependencies": ("0366d6", "Dependency update"),
    "blocked": ("e99695", "Waiting on a decision or an outside dependency"),
}

# No bypass actors: agents act as the owner's admin account, so an admin bypass would let them push straight to master.
# Zero required approvals, because GitHub forbids approving your own pull request.
MASTER_RULESET = {
    "name": "master",
    "target": "branch",
    "enforcement": "active",
    "conditions": {"ref_name": {"include": ["~DEFAULT_BRANCH"], "exclude": []}},
    "bypass_actors": [],
    "rules": [
        {"type": "deletion"},
        {"type": "non_fast_forward"},
        {"type": "required_linear_history"},
        {
            "type": "pull_request",
            "parameters": {
                "required_approving_review_count": 0,
                "dismiss_stale_reviews_on_push": False,
                "require_code_owner_review": False,
                "require_last_push_approval": False,
                "required_review_thread_resolution": False,
                "allowed_merge_methods": ["squash"],
            },
        },
        {
            "type": "required_status_checks",
            "parameters": {
                "strict_required_status_checks_policy": False,
                "required_status_checks": [{"context": "check"}, {"context": "commitlint"}],
            },
        },
    ],
}


def run(*args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(args, check=check, capture_output=True, text=True)


def api(method: str, path: str, body: object | None = None, check: bool = True) -> subprocess.CompletedProcess[str]:
    args = ["gh", "api", "--method", method, f"repos/{REPO}{path}"]
    if body is None:
        return run(*args, check=check)
    return subprocess.run([*args, "--input", "-"], input=json.dumps(body), check=check, capture_output=True, text=True)


def step(title: str) -> None:
    print(f"==> {title}")


def ensure_repository() -> None:
    if run("gh", "repo", "view", REPO, check=False).returncode != 0:
        step(f"Creating public repository {REPO}")
        run("gh", "repo", "create", REPO, "--public")
    if run("git", "remote", "get-url", "origin", check=False).returncode != 0:
        run("git", "remote", "add", "origin", f"https://github.com/{REPO}.git")


def apply_settings() -> None:
    step("Repository settings")
    api("PATCH", "", SETTINGS)

    step("Actions permissions")
    api("PUT", "/actions/permissions/workflow", {"default_workflow_permissions": "read", "can_approve_pull_request_reviews": False})


def apply_security() -> None:
    step("Security features")
    api("PUT", "/vulnerability-alerts")
    api("PUT", "/automated-security-fixes")
    scanning = {
        "security_and_analysis": {
            "secret_scanning": {"status": "enabled"},
            "secret_scanning_push_protection": {"status": "enabled"},
        }
    }
    if api("PATCH", "", scanning, check=False).returncode != 0:
        print("    secret scanning is unavailable on this plan; skipped")


def apply_labels() -> None:
    step("Labels")
    existing = json.loads(run("gh", "label", "list", "--repo", REPO, "--limit", "200", "--json", "name").stdout)
    for label in existing:
        if label["name"] not in LABELS:
            run("gh", "label", "delete", label["name"], "--repo", REPO, "--yes")
    for name, (color, description) in LABELS.items():
        run("gh", "label", "create", name, "--repo", REPO, "--color", color, "--description", description, "--force")


def apply_ruleset() -> None:
    step("Ruleset master")
    existing = {r["name"]: r["id"] for r in json.loads(api("GET", "/rulesets").stdout)}
    if "master" in existing:
        api("PUT", f"/rulesets/{existing['master']}", MASTER_RULESET)
    else:
        api("POST", "/rulesets", MASTER_RULESET)


def main() -> None:
    try:
        ensure_repository()
        apply_settings()
        apply_security()
        apply_labels()
        apply_ruleset()
    except subprocess.CalledProcessError as error:
        sys.exit(f"{' '.join(error.cmd)} failed:\n{error.stderr}")
    print(f"==> Done: https://github.com/{REPO}")


if __name__ == "__main__":
    main()
