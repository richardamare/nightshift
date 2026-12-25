# Product

## The problem

AI agents can already deliver large changes when somebody splits the work, sends reviewers, and pushes it forward. Today that somebody is one long conversation with an agent. It works, and it has four limits:

- **It stops when the conversation stops.** A closed laptop, a full context window, or a usage limit pauses everything.
- **It needs you as the clock.** You ask where things stand, you say "continue", and you find out late that an agent was waiting for you.
- **It is hard to copy.** The way of working lives in one project's files and one person's habits. A second project or a colleague starts again.
- **Its rules are requests.** A prompt can ask an agent not to merge a risky change. Nothing stops the agent that does it anyway.

A review of past runs shows that the way of working itself is worth keeping. In about two of every five units, at least one reviewer refused the first version. Those problems were found before the merge.

## Who it is for

**Decided.** Nightshift starts with one person who runs several projects on two computers. It is designed for a small team from the first version, because sharing and permissions are hard to add later.

| Person     | Wants to                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------- |
| Author     | order work, agree on the plan, and come back to a finished change with proof                |
| Approver   | see only the changes in the code they own, with one clear question for each                 |
| Team admin | improve the shared workflow once and let each project take the new version when it is ready |

## What changes in your day

| Step                 | Today                                                                   | With Nightshift                                                                                                                   |
| -------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Start                | You explain the task and how to work on it.                             | You explain the task. The project already knows how to work.                                                                      |
| Plan                 | The agent writes a plan and waits in the conversation.                  | You get the plan to approve when its risk calls for it.                                                                           |
| Build                | The main conversation starts each agent and must stay open.             | The server starts agents on your computers. You can close the laptop you talk from. Work continues on any computer that is awake. |
| Second project       | You run a second conversation and watch both.                           | Both projects run at the same time and share the limits you set.                                                                  |
| Question             | It waits in a conversation until you look there.                        | The lead answers what it can. The rest comes to you as one batch with recommendations.                                            |
| Status               | You ask.                                                                | You look at one waiting list. It says what needs you and what is running.                                                         |
| Usage limit or crash | You notice, wait, and tell the agent to continue.                       | The server hands the unfinished step out again.                                                                                   |
| Check                | You start the application and click through it, or you trust the tests. | You watch a recording of the feature in the running application.                                                                  |
| Risky change         | It depends on somebody noticing it.                                     | The server sees that the change touches a sensitive area and asks the owner.                                                      |
| New project          | You copy files and explain everything again.                            | You add a short project file and pick a version of the team workflow.                                                             |

## What it does

**Decided:**

- It runs the whole path: plan, build, review, fix, prove, and merge.
- A server owns the state. Agents and conversations can be replaced at any time.
- Nightshift starts agents itself. T3 Code is the model for the behaviour, mainly for connecting agents and for SSH. The code is Nightshift's own, neither a fork nor a copy.
- An agent uses the subscription of the person who started it. A person signs in inside the agent's own program, and Nightshift never receives or stores that sign-in.
- The application for people is an ordinary web page.
- Statistics of the operation come from Jaeger, Prometheus and Grafana, not from code of Nightshift's own.
- A project can switch between Claude Code and Codex without changing its workflow.
- Teams share workflows, roles, and rules as versioned YAML.
- Each kind of action has a clear answer: the agent does it alone, asks the lead, asks an approver, or never does it.
- Each project names its sensitive code. A change there gets more review and may need its owner's approval.
- Finished work is proven in the running application, preferably with Playwright.

**Proposed:**

- Every run uses the configuration it started with. A new version of the workflow changes only new runs.
- Silence is never a yes. An unanswered question waits and reminds.
- After one round of fixes and one attempt by a fresh agent, a person decides.
- The next steps are Claude Code and Codex started by Nightshift on one Mac, the same on another Mac over SSH, agents in the cloud with one container for each session, other agents through the ACP protocol, and a web page that starts with everything that waits for a person.
- Where a session runs is a replaceable part. The rules about gates, review and proof stay.

## What it does not do yet

The web page and agents in the cloud are not built yet. The [build order](DESIGN.md#build-order) says where they stand.

These come after the first version works:

- Slack and other chat tools
- agents that run all the time and look for work
- scores that compare models and workflows
- shared team knowledge. The first version keeps only notes and knowledge for one project

Nightshift does not replace the coding agent, the Git host, or the project's own CI.

## When the first version is done

**A. Two projects at once.** Two projects run at the same time on two computers and never use a limited resource, such as a local test environment, at the same moment.

**B. Nothing is lost.** Somebody kills an agent, a runner, and the server in the middle of the work. Every step is finished once and every change is merged once.

**C. No risky merge without a person.** A one-line change in a sensitive area stops until its owner approves that exact commit. An older approval does not count.

**D. A shared team workflow.** Two people with different roles use one workflow in two projects. A forbidden action stops and reaches the right person. A new version of the workflow does not change a run in progress.

Each proof runs first with pretend agents and then with real ones.

## Decisions still open

| Question                                    | Proposal                                                                                                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which part of the day should improve first? | Work continues without you, the waiting list replaces status questions, and the lead's laptop can be closed.                                                     |
| Which sensitive areas always need approval? | Sign-in, permissions, secrets, and data. Others need it only when a reviewer is unsure.                                                                          |
| Who approves in a team of one?              | The author may, and the screen says so. From the second member on, somebody else must.                                                                           |
| Which problems must be fixed?               | Undecided. The draft scores likelihood times impact, from 1 to 100, and fixes everything from 5 up. That lets almost nothing pass, so the number may be too low. |
| Which project goes first?                   | Undecided. A small throwaway project is the safest start.                                                                                                        |
