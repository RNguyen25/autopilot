# GitHub repository setup

Status: planned; remote settings have not been inspected or changed.

Repository: [RNguyen25/autopilot](https://github.com/RNguyen25/autopilot).
Default branch in the remote Git repository: `main`.

The documentation setup branch is published as `codex/capstone-repo-setup`.
The setup PR has not been created; [start it on GitHub](https://github.com/RNguyen25/autopilot/pull/new/codex/capstone-repo-setup)
after API access is restored, or have the agent create it through the authenticated CLI.

## Access and issue tracking

- Verify the existing teammate is an accepted collaborator with write access;
  inspect pending invitations separately.
- Leave the two unknown teammates pending until their GitHub usernames are supplied.
- Keep repository visibility unchanged.
- Enable Issues and publish the two drafts in `docs/starter-issues.md`.
- GitHub Issues and PRs are enough for initial tracking; no project board is required.

## Protect main

Configure an active rule for `main` with:

- Require a pull request before merging.
- Require one approving review, including for administrators.
- Dismiss stale approvals when new commits are pushed.
- Require all review conversations to be resolved before merging.
- Block force pushes and branch deletion.
- Do not require status checks until meaningful CI checks exist and pass on PRs.

One approval supports the current two-person collaboration: Richard reviews the
teammate's PR, and the teammate reviews Richard's PR. Do not enable a requirement
for a second approval while only two contributors are active.

If GitHub's plan or repository visibility prevents enforcement, record that
limitation explicitly. Do not change repository visibility or purchase a plan
without the owner's instruction.

## Verify the setup

- Read back the active rule and confirm it targets `main` and enforces the policy.
- Confirm Issues are enabled and both starter issue URLs exist.
- Open the setup PR and confirm it shows the required review.
- Let the teammate perform the clone, push, and review exercise; do not claim their
  access is tested merely because Richard can authenticate.
- Add the setup PR and issue URLs to the documentation and remove pending status
  only after the corresponding operations succeed.
