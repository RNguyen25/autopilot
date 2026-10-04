# GitHub repository setup

Repository: [RNguyen25/autopilot](https://github.com/RNguyen25/autopilot).
Verified October 3, 2026: private, default branch `main`, Issues enabled,
`RNguyen25` has admin access, and `Ungter` has accepted write access. No invitations
were pending. Two remaining teammates have not supplied their usernames.

[Setup PR #3](https://github.com/RNguyen25/autopilot/pull/3) was merged with the owner’s approval; no teammate review was required for that PR. Starter issues: [#1](https://github.com/RNguyen25/autopilot/issues/1) and [#2](https://github.com/RNguyen25/autopilot/issues/2).
GitHub Issues and PRs are sufficient for initial tracking; no project board is required.

## Main protection — pending plan upgrade

GitHub returned HTTP 403 for both rulesets and classic protection: this private
repository needs an eligible paid plan or public visibility. The owner chose to
keep it private and upgrade the plan. No visibility change is authorized.
Reviewed PRs are currently a team convention, not technical enforcement.

When available, protect `main` with:

- PR required with one approving review, including for administrators.
- Dismiss stale approvals after new commits.
- Resolve every review conversation before merging.
- Block force pushes and branch deletion.
- Add required CI status checks only after meaningful application checks exist.

One approval fits two active contributors: Richard reviews `Ungter` and vice versa.
Do not require two approvals while only two contributors are active.

## Verification

- Read back protection and confirm its branch and exact policy after configuration.
- Read back both starter issues and the setup PR after publication.
- Have the teammate perform their own clone/push/review exercise.
- Update context/roadmap when enforced protection becomes available.
