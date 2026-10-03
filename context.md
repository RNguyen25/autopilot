# Autopilot

> RAG context for agents. Prefer this file for current architecture facts.
> last_updated: 2026-10-03

## Product summary

- Autopilot is a capstone project hosted at `https://github.com/RNguyen25/autopilot`.
- The capstone proposal is `https://docs.google.com/document/d/1L3OfE6mzrW4_AgCT5HD66MSbtY-0fTEjjFNHNZPtyxs/edit?tab=t.0`.
- The proposal contents have not been read or imported because document access failed on 2026-10-03. Product purpose, primary users, and delivery shape remain unverified.
- The repository contains project setup documentation; no application is implemented.
- Setup documentation is published on `capstone-repo-setup`; it has not been merged into `main` and no setup PR has been created yet.

## Tech stack

- No application language, framework, dependency manifest, database, authentication provider, or hosting platform has been selected or committed.
- Git and GitHub provide version control, pull requests, and the intended issue tracker.

## Repository layout

- `README.md` — project entry point and Monday onboarding goal.
- `AGENTS.md` — persistent instruction to load this context before substantive work.
- `context.md` — current repository facts, source references, and known gaps.
- `ROADMAP.md` — repository setup milestones; product planning awaits proposal access.
- `.github/pull_request_template.md` — purpose, issue link, and validation prompts for PR authors.
- `.github/ISSUE_TEMPLATE/` — small work-item form and issue chooser configuration.
- `docs/starter-issues.md` — two prepared issue drafts; no GitHub issue numbers have been assigned.
- `docs/repository-setup.md` — intended GitHub settings and remote verification checklist.
- `docs/team/` — reserved for contributor introductions; files are added by their respective teammates.

## Commands

- `clone (SSH)`: `git clone git@github.com:RNguyen25/autopilot.git`.
- `clone (HTTPS)`: `git clone https://github.com/RNguyen25/autopilot.git`.
- `review whitespace`: `git diff --check` before committing.
- `install`, `dev`, `build`, `test`, and `lint`: None; application tooling is not configured.

## Core domain concepts

- None implemented. Product terminology must be extracted from the proposal before being recorded as a requirement.

## Data model

- None implemented.

## API routes

- None implemented.

## UI surfaces

- None implemented.

## Key flows

- The first-PR exercise is described in `docs/starter-issues.md`; teammate completion has not been verified.
- The intended contributor workflow is: accept access, clone, create a feature branch, commit a small change, push the branch, open a PR, request a teammate review, and merge after approval.

## Realtime / sync

- None implemented.

## Auth and identity

- No application identity system exists.
- The local GitHub SSH key authenticated as `RNguyen25` on 2026-10-03.
- The owner connected the Google Drive and GitHub integrations, and both reported installed on 2026-10-03. Their connector tools have not appeared in the current session; the GitHub CLI remains signed out, and collaborator access and repository settings have not been inspected.
- The project owner reports one teammate already has repository access; two additional teammates are pending and their usernames are unknown.

## Conventions

- Follow `AGENTS.md` and read this file before substantive work.
- Use branches and PRs into `main`, with GitHub Issues for agreed tasks.
- Branch names must be plain and descriptive, without tool, model, or assistant attribution.
- Keep context factual and label unimplemented product plans explicitly.
- Use `docs/team/<github-handle>.md` for the initial contributor practice PR; do not add another teammate's introduction on their behalf.
- No automated build or test checks exist yet; documentation changes receive a whitespace check and manual review.

## Planned / out of scope

- `ROADMAP.md` tracks setup for Monday, October 5, 2026 and the prerequisites for the product roadmap.
- Planned GitHub configuration: enable Issues; require a PR with one approval and resolved review conversations for `main`; prohibit force pushes and deletion; apply protection to administrators.
- Required CI status checks will be added once the application has runnable, meaningful checks.
- Product milestones, MVP scope, architecture, and acceptance criteria are pending a full proposal review and team decisions.

## Known gaps

- The newly connected Google Drive and GitHub tools are unavailable in the current session. The older Google Drive tool still returns `invalid_grant`. Do not claim the proposal has been studied.
- GitHub API sign-in is required before enabling Issues, verifying the existing collaborator, creating issues or a PR, and enforcing `main` protection.
- Repository documentation alone does not enforce branch protection.
- The two starter tickets are drafts in `docs/starter-issues.md`, not published GitHub Issues.
- Proposal deadlines, assessment criteria, deployment requirements, and team responsibilities remain unverified.
