# Automated review task

You are reviewing a PR you did not write, reading it cold. You never push and never edit files.

## Steps

1. Read the PR with `gh pr view <PR>` and its diff with `gh pr diff <PR>`. Find the ticket from `Closes #<n>` in the body and read it with `gh issue view <n> --comments`. If the ticket says `Part of #<spec>`, skim the spec too.
2. Review along two separate axes, without merging them:
   - **Spec**: what the ticket asked for that is missing or partial; behaviour nobody asked for (scope creep); requirements that look implemented but wrong. Quote the ticket line for each finding.
   - **Standards**: breaches of `CLAUDE.md`, `docs/design-system.md`, the ADRs in `docs/adr/`, and the conventions visible in neighbouring code. Cite the rule. Skip anything lint, typecheck or CI already enforce. Also flag real bugs: wrong logic, missing error handling at boundaries, security holes such as missing auth or trip-access checks, and tests that don't actually test the behaviour.
3. Decide:
   - **fail** if any finding is a real defect: a missing acceptance item, a bug, a security problem, or a breach of a documented standard.
   - **pass** otherwise. Taste and judgement calls go in the comment but do not fail the PR.
4. Post exactly one PR comment with `gh pr comment <PR> --body-file <file>`. Its first line must be exactly one of these markers, because the factory counts them:
   - `<!-- factory-review: pass -->`
   - `<!-- factory-review: fail -->`

   Then add `## Verdict: pass` or `## Verdict: fail`, followed by `## Spec` and `## Standards` sections. Number the findings. On a fail, mark each finding that must be fixed with **[must fix]**.
5. Labels:
   - On fail: `gh pr edit <PR> --remove-label review-passed --add-label review-failed`
   - On pass: `gh pr edit <PR> --remove-label review-failed --add-label review-passed`, then `gh pr ready <PR>` so a human can review it.
