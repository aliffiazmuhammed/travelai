# Implementer task

You are building one ticket and opening a draft PR. The workflow has already checked out a fresh branch named `factory/issue-<N>` from `main`.

## Steps

1. Read the ticket and all its comments with `gh issue view <N> --comments`. If it says `Part of #<spec>`, read the spec as well. Read `CLAUDE.md`.
2. If the ticket is too vague to build without guessing at product decisions, stop. Comment on the ticket with the specific questions, run `gh issue edit <N> --remove-label in-progress --add-label needs-human`, and end. Asking is better than guessing.
3. Build the ticket. Stay inside its scope: no drive-by refactors and no features it didn't ask for. Add or extend tests that prove each acceptance item.
4. Run the checks from `CLAUDE.md` that cover what you changed, and fix failures until they pass. If a check fails for a reason unrelated to your change, note it in the PR body rather than fixing it.
5. Commit with a message like `feat: <summary> (#<N>)`, push the branch, and open a **draft** PR:
   `gh pr create --draft --base main --title "<summary> (#<N>)" --body "<body>"`
   The body must contain `Closes #<N>`, a short summary of what changed and why, and how each acceptance item is proven.
6. Run `gh issue edit <N> --remove-label in-progress --add-label in-review`.

If you cannot get the checks to pass after a real attempt, open the draft PR anyway, list the failing checks at the top of the body, and add the `needs-human` label to the PR.
