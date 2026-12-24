# Rework task

An automated review failed this PR. Fix only what it named. The workflow has already checked out the PR's branch.

## Steps

1. Read the newest comment on the PR that starts with `<!-- factory-review: fail -->` (`gh pr view <PR> --comments`). Its **[must fix]** findings are your whole scope. Read the ticket from `Closes #<n>` for context.
2. Fix each **[must fix]** finding. Leave the other findings alone unless a fix is trivial and inside the same lines. Do not refactor or add features.
3. If you think a finding is wrong, don't change the code for it. Explain why in your comment instead, so the next review or a human can judge.
4. Run the checks from `CLAUDE.md` that cover the files you changed, and get them passing.
5. Commit as `fix: address review on #<PR>` and push to the same branch. Pushing starts a fresh automated review.
6. Run `gh pr edit <PR> --remove-label review-failed`, then post one short PR comment listing what you fixed and anything you disputed.
