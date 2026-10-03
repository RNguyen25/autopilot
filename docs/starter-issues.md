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
- [ ] Clone `RNguyen25/autopilot` using the steps in `CONTRIBUTING.md`.
- [ ] Create a personal feature branch and add the introduction file.
- [ ] Run `git diff --check`, commit, and push the branch.
- [ ] Open a PR into `main`, link this issue, and request Richard's review.
- [ ] Receive an approval and merge through the protected PR workflow.
- [ ] Record any access or setup problem in the issue so the next teammate can avoid it.

Repeat the exercise for the two additional teammates once they join. Each person
must perform their own clone and push; a PR created for them does not verify access.

## Issue 2: Improve the first-contribution guide after a fresh clone

**Goal:** make one useful, small documentation improvement based on a teammate's
actual onboarding experience.

**Scope:** one focused edit to `CONTRIBUTING.md` or `README.md`, such as clarifying
an invitation step, SSH/HTTPS choice, branch naming, or where to request a review.
If onboarding has no gaps, add a short "What success looks like" checklist showing
where the contributor sees their branch, PR, and review on GitHub.

**Acceptance criteria**

- [ ] Complete the clone-and-PR exercise in the first issue.
- [ ] Identify one concrete confusing or missing step, or use the checklist fallback.
- [ ] Make a small documentation change in a new branch.
- [ ] Check rendered Markdown and run `git diff --check`.
- [ ] Open a PR into `main`, link this issue, and explain how the edit helps the next teammate.
- [ ] Receive a teammate's approval and merge through the protected PR workflow.

Application work will receive separate issues after the proposal has been reviewed.
