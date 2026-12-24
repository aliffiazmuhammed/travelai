# Software factory

Agents in GitHub Actions turn an approved spec into reviewed PRs. They hand work to each other only through issues, labels and PRs, so every step can be read and undone. A human decides at three points: what to build, how it is split, and what merges.

```
you: discuss → spec issue ──label spec-approved──▶ Decompose ──▶ tickets labelled `proposed`
you: review the ticket list ──label ready──▶ Implement ──▶ draft PR
                                                 │
                         ┌──── Review ◀─────────┘  (also on every push)
                         │ fail → `review-failed` → Rework → push → Review   (max 3, then `needs-human`)
                         │ pass → `review-passed`, PR marked ready
you: review and merge ───┘ ──▶ Next: dispatches `blocked` tickets whose dependencies just closed
```

## Labels

| Label | Set by | Means |
|---|---|---|
| `spec-approved` | you | Start decomposing this spec issue |
| `decomposed` | Decompose | The spec has been split |
| `proposed` | Decompose | A ticket waiting for your approval |
| `ready` | you | Build this ticket |
| `blocked` | Implement | Waiting on its `Depends on:` tickets; Next restarts it |
| `in-progress` | Implement | An agent is building it |
| `in-review` | Implement | A PR is open for it |
| `review-failed` / `review-passed` | Review | The automated review's verdict |
| `needs-human` | any | An agent stopped and needs you |
| `no-factory` | you | Put this on a PR to skip automated review on later pushes |

## Your loop

1. Discuss the feature with Claude until you agree on it, then write it up as one spec issue. Put the decisions in the body or the comments.
2. Add `spec-approved`. Read the tickets it produces, edit or close any you disagree with, and swap `proposed` for `ready` on the ones to build: `gh issue edit 51 52 53 --remove-label proposed --add-label ready`. Tickets with open dependencies park themselves as `blocked` and start on their own later.
3. Watch for `needs-human` (`gh issue list --label needs-human` and `gh pr list --label needs-human`).
4. Review the PRs marked ready and merge them. When something slips past the automated review, add a rule for it to `review.md` or a check to CI, so it gets caught automatically next time.

## Tuning

- Task instructions: `.github/factory/*.md`. Wiring, models and turn limits: `.github/workflows/factory-*.yml`.
- Rework cap: `MAX_FAILS` in `factory-rework.yml`.
- `FACTORY_TOKEN` has no `workflows` permission, so agents cannot change their own wiring. Change it by hand.
