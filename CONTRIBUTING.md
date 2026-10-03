# Contributing

## First onboarding PR

On Monday, October 5, 2026, the existing teammate can make the first small practice PR. The other two teammates can follow the same steps after they have repository access.

1. If you received a GitHub collaborator invitation, accept it first. Collaborators can work in this repository directly; you do not need to fork it.
2. Clone the repository using either SSH or HTTPS:

   ```sh
   git clone git@github.com:RNguyen25/autopilot.git
   ```

   Or, if you have not set up SSH keys:

   ```sh
   git clone https://github.com/RNguyen25/autopilot.git
   ```

3. Enter the repository and make a branch. Replace `your-github-handle` with your lowercase GitHub handle:

   ```sh
   cd autopilot
   git switch -c docs/your-github-handle-onboarding
   ```

4. Create the introduction folder with `mkdir -p docs/team`, then add `docs/team/your-github-handle.md` in your editor with a brief introduction or what you hope to work on. Share only information you are comfortable including in the repository; do not add secrets, credentials, or private information. No personal details are required.
5. Commit and push your branch:

   ```sh
   git add docs/team/your-github-handle.md
   git diff --cached --check
   git commit -m "docs: add team onboarding note"
   git push -u origin docs/your-github-handle-onboarding
   ```

6. Open a pull request in GitHub from your branch into `main`. You can use the **Compare & pull request** prompt or choose **New pull request**. The GitHub CLI is optional if it is already installed and signed in: `gh pr create --base main`.
7. Ask one teammate to review it. Once an issue exists for your work, link it in the PR; do not make up an issue number. For this practice PR, leave the issue link blank if there is no relevant issue.

Keep work on your branch and use a pull request for changes to `main`. Do not push directly to `main`.

If cloning or pushing fails, confirm that you accepted the invitation and that
your SSH key or HTTPS sign-in uses the GitHub account that received access.
HTTPS authentication uses GitHub sign-in or a token, rather than your account password.
Record the exact error in the onboarding issue without including credentials.

After your PR is approved and merged, refresh your local copy before starting another change:

```sh
git switch main
git pull --ff-only origin main
git switch -c docs/your-github-handle-next-change
```
