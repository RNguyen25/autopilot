# Starter GitHub issue drafts

These are prepared drafts. Publish exactly two issues after GitHub API access is
available, then replace the draft status here with their issue links. Do not infer
an assignee from an unverified collaborator list.

## Issue 1: Verify collaborator access with a first introduction PR

**Goal:** verify the existing teammate can contribute before Monday, October 5, 2026.

**Small change:** the teammate adds `docs/team/<github-handle>.md` containing their
preferred name or handle, GitHub profile link, and one sentence about what they
would like to work on. Avoid private contact details.

**Acceptance criteria**

- [ ] Accept the GitHub repository invitation if still pending.
- [ ] Clone with `git clone git@github.com:RNguyen25/autopilot.git` or `git clone https://github.com/RNguyen25/autopilot.git`.
- [ ] Create a personal feature branch and add the introduction file.
- [ ] Run `git diff --check`, commit, and push the branch.
- [ ] Open a PR into `main`, link this issue, and request Richard's review.
- [ ] Receive an approval and merge through the protected PR workflow.
- [ ] Record any access or setup problem in the issue so the next teammate can avoid it.

Repeat the exercise for the two additional teammates once they join. Each person
must perform their own clone and push; a PR created for them does not verify access.

## Issue 2: Capture the capstone proposal in a short project brief

**Goal:** make the agreed capstone requirements easy to find in the repository.

**Scope:** add `docs/proposal-summary.md`, a short source-linked brief extracted
from the proposal. This task requires access to the complete proposal and does
not choose a technology stack or implement application features.

**Acceptance criteria**

- [ ] Read the complete proposal and include its source link and review date.
- [ ] Summarize the problem, intended users, and required deliverables.
- [ ] Record deadlines, constraints, evaluation criteria, and non-goals only when present in the source; otherwise mark them unspecified.
- [ ] Separate explicit requirements from assumptions or unresolved questions.
- [ ] Add the brief in a new branch and update the source link in `context.md`.
- [ ] Check rendered Markdown and run `git diff --check`.
- [ ] Open a PR into `main`, link this issue, and request a teammate's source check.
- [ ] Receive a teammate's approval and merge through the protected PR workflow.

Application work will receive separate issues after the proposal has been reviewed.
