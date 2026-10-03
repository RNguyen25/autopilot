# Autopilot roadmap

Updated: October 3, 2026.

This is the repository setup roadmap. The proposal-based product roadmap is pending
document access; no application features or architecture are implied by these milestones.

## 1. Prepare the shared repository

- [x] Define a small first-PR exercise in the starter issue draft.
- [x] Add a PR template and small work-item issue template.
- [x] Add `context.md` and a root `AGENTS.md` instruction to read it.
- [x] Prepare two small starter issue drafts in `docs/starter-issues.md`.
- [x] Publish `capstone-repo-setup` to GitHub.
- [ ] Open the setup PR and merge after the existing teammate's review.
- [ ] Verify the existing teammate's accepted write access.
- [ ] Enable GitHub Issues and publish the two starter issues.
- [ ] Protect `main` using the policy in `docs/repository-setup.md`.

## 2. Monday, October 5, 2026: exercise collaboration

Acceptance: each participating teammate can clone the repo, push their own branch,
open a PR, and participate in a review.

- [ ] The existing teammate opens a small introduction PR from their own clone.
- [ ] Richard reviews the introduction PR; the teammate reviews the setup PR.
- [ ] Confirm the required review blocks merging until an approval is present.
- [ ] Merge only after the required review and resolve any review conversations.
- [ ] Add the two remaining teammates when their GitHub usernames are available;
      repeat the same exercise for each.

## 3. Establish the product roadmap from the proposal

Gate: read the complete proposal before selecting a stack or inventing feature tickets.

- [ ] Record a reviewed proposal summary in `docs/proposal-summary.md`, including
      source link and review date.
- [ ] Identify the problem, intended users, required deliverables, constraints,
      deadlines, evaluation criteria, and explicit non-goals.
- [ ] Separate proposal commitments from team assumptions and unresolved decisions.
- [ ] Agree on the smallest end-to-end feature the team can demonstrate.
- [ ] Replace this planning gate with ordered product milestones, clear exit criteria,
      dependencies, and agreed owners or unassigned tasks.
- [ ] Update `context.md` with the proposal summary and agreed plans, keeping all
      unimplemented features under planned work.

## 4. Begin implementation after scope is agreed

- [ ] Select and record the technology stack and local setup commands.
- [ ] Open small implementation issues from the first product milestone.
- [ ] Scaffold the application and meaningful build/test checks in a reviewed PR.
- [ ] Add passing CI checks to `main` protection after verifying they run on PRs.
- [ ] Deliver and demo the first end-to-end feature, then update context and roadmap.

Product dates and feature names remain unset until they are verified from the proposal.
