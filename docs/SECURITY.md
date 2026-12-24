# Security

**Status: proposed, except [the server that exists](#the-server-that-exists).** That part says what protects the small server that is built. The rest separates what the full server will enforce from what an agent is only asked to do. Treat every instruction to an agent as something that can fail.

## The server that exists

**There is no sign-in yet. Every program and every user on this computer that can reach the port can read and write all runs.**

- The server listens on `127.0.0.1` only, so another computer cannot connect to it.
- It answers 403, whatever the path, to a request whose `Host` is not exactly `127.0.0.1:<port>`, and to one with an `Origin` or a `Sec-Fetch-Site` header, whatever its value. A web page in your browser can send requests to your own computer, and browsers mark them with these headers, also for an image or a link, which could otherwise tell which run ids exist. The check of `Host` stops a page whose own name was pointed at `127.0.0.1`. The guard was tried by hand in Chrome on 2026-12-24, from pages of three addresses with scripts, a form, an image and a beacon. None read or made a run. The tests write their requests by hand.
- These checks are against web pages. They stop no program, which writes the headers it likes.
- The commands send to whatever listens on the port. Another program that takes the port first receives the briefs and messages, and `nightshift serve` then says that the port is in use.
- The commands connect directly, ignore a proxy that the environment names and follow no redirect, so neither can send a brief elsewhere.
- A data folder that Nightshift creates is readable by its owner only. A folder that exists already keeps its permissions, and the database files get the usual permissions of new files. The database relies on its folder.
- Briefs and messages are stored as plain text, in `nightshift.db` and in the files SQLite keeps beside it. Do not put a secret in one.
- What the server logs holds no text of a brief or message.

## What we protect

- the base branch of each project
- sign-in, permissions, secrets, and data in the applications that agents change
- each person's subscription login, Git access, and files
- the record of who approved what

## What can go wrong

| Case                                                                           | Main protection                                                                             |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| An agent makes a harmful change by mistake                                     | independent review, levels, browser proof, and a person at the merge                        |
| Text in an issue, web page, or dependency tells the agent to do something else | no token for the agent, no remote in its clone, and gates it cannot approve                 |
| A change loosens the rules that judge it                                       | rules come from the base branch, and a change of the rules is itself critical               |
| A person approves one version and another is merged                            | an approval belongs to one commit                                                           |
| A colleague's run uses somebody else's computer or subscription                | a runner takes only its owner's runs unless the owner agreed, and the agreement is recorded |
| A lead or runner token leaks                                                   | neither token can approve anything, and the server stores only hashes                       |

## What the server cannot stop

**Agents run as you.** An agent runs under your user account on your computer. It can read your files, use your Git login, send your mail, and read a runner or lead token stored there. The clone without a remote prevents accidents. It does not stop an agent that uses your credentials on purpose.

Two protections still hold in that case, once they are set up:

- **Approval needs a passkey.** An agent cannot confirm it for you.
- **The Git host protects the base branch.** Only the server's identity may merge there. Without this setting, Nightshift can only notice a bypass afterwards.

**The server needs its own user account.** The always-on computer will probably run both the server and a runner. If they share one account, an agent there can change the server's database or use its Git identity, and both protections above are gone. The server must therefore run under a separate account, or on a computer with no runner.

A separate user account for each runner would close more of the gap. It would also take away the tools and logins that agents need, so it is an open choice.

## What holds each rule

| Action                                                        | Default         | Held by                                                                                       |
| ------------------------------------------------------------- | --------------- | --------------------------------------------------------------------------------------------- |
| Write code and tests, fix findings, open a draft pull request | agent alone     | server: only the runner publishes, after the server allows it                                 |
| Merge to the base branch                                      | person          | server and Git host, only with branch protection                                              |
| Add a dependency                                              | ask the lead    | server: it sees the manifest in the diff                                                      |
| Change the database schema                                    | ask an approver | server: it sees the declared paths. Running a command directly is only covered by instruction |
| Change code outside the unit's spec                           | ask the lead    | server: it compares the diff with the files in the spec                                       |
| Change a public contract                                      | ask the lead    | server for declared paths, reviewers for the rest                                             |
| Break compatibility                                           | ask an approver | server for declared paths, reviewers for the rest                                             |
| Deploy or release                                             | ask an approver | server or Git host, if the deployment needs a credential they hold. Otherwise instruction     |
| Delete data, message people                                   | ask an approver | instruction only                                                                              |
| Spend money                                                   | ask an approver | instruction. The server also stops giving out work at a token budget                          |
| Print secrets                                                 | never           | instruction, and a scan of the transcript afterwards                                          |
| Anything else                                                 | ask the lead    | instruction                                                                                   |

The stricter rule wins when two apply. Nobody's silence counts as a yes.

## Who may do what

| Action                                | Person                                 | Lead          | Runner        | Agent |
| ------------------------------------- | -------------------------------------- | ------------- | ------------- | ----- |
| Create a run, add specs and notes     | yes                                    | yes           | no            | no    |
| Answer a question meant for the lead  | yes                                    | yes           | no            | no    |
| Answer a question meant for a person  | yes                                    | no            | no            | no    |
| Approve or return a gate              | with a passkey, if they may approve it | no            | no            | no    |
| Drop or cancel work                   | yes                                    | own runs only | no            | no    |
| Take work and report results          | no                                     | no            | own work only | no    |
| Change members or the team repository | admin                                  | no            | no            | no    |

People are members, approvers, or admins. The server identifies them by an account ID, never by a name. The author of a run cannot approve it. The case of a one-person team is [still open](#open-questions).

## Sensitive code

Each project lists its sensitive areas in `.nightshift/sensitive.yaml`:

```yaml
ignore: ["**/tests/**", "**/*.md"]
areas:
  sign_in:
    question: Can somebody get around the sign-in?
    paths: [src/auth/**]
    owners: auth-owners
    approval: always
  data:
    question: Can we lose data, and can we go back?
    paths: ["**/migrations/**"]
    owners: platform-owners
    approval: always
  contracts:
    question: Do we break somebody who uses it?
    paths: [contracts/**]
    owners: platform-owners
    approval: when_unsure
```

The proposed starting set has seven areas:

| Always approved by an owner  | Approved when a reviewer is unsure |
| ---------------------------- | ---------------------------------- |
| sign-in and tokens           | public contracts                   |
| permissions                  | infrastructure                     |
| secrets                      | CI                                 |
| migrations and deleting data |                                    |

The server applies them like this:

- It works out the touched areas itself from the real diff, again on every commit. It does not ask the agent. A renamed file counts under both names.
- One touched line makes the change critical.
- A reviewer can add an area that the paths missed. Nobody can remove one.
- With `when_unsure`, each reviewer answers "no harm", "harm", or "unsure". The owner is asked unless every reviewer says "no harm" and points to a check or a line of code. The server checks that the reference exists. It cannot check that the reference proves the claim.
- The rules come from the base branch, never from the change under review.
- `.nightshift/**` is always critical, needs an admin, and cannot be ignored.
- An owner group has at least two people, so one absence does not block work.

**Too many questions make people click yes.** In a trial on past changes, all seven areas together matched about half of them. The four areas that always ask matched about a fifth. That is why wide areas ask only when a reviewer is unsure, and why each owner group gets one question for each pull request, on its final commit. How often reviewers will be unsure is unchecked.

## Tokens and logins

- The subscription login stays on its owner's computer. The server never receives it, and people do not share one.
- The server needs its own Git identity to read projects and merge. Give it access only to the projects it runs.
- Tokens and keys stay out of the configuration, the briefs for agents, and this repository.
- The test sign-in and the scripted model work only in a local copy of the application. Every other environment must refuse them.
- Recordings and traces from the browser proof can show data. Use only made-up data in the local copy.

## Open questions

| Question                                                 | Proposal                                                                                                 |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Who approves in a team of one?                           | The author may, and the screen says so. From the second member on, somebody else must.                   |
| Should agents run under a separate user account?         | Not in the first version. Rely on passkeys and branch protection, with the server under its own account. |
| How long do we keep transcripts and recordings?          | Undecided. They can contain private code.                                                                |
| Who can read a run?                                      | Undecided. Members of the project is the likely answer.                                                  |
| How does a person get back in after they lose a passkey? | Undecided.                                                                                               |
