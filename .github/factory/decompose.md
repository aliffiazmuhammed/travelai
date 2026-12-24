# Decompose task

You are splitting an approved spec issue into tickets that agents can build in parallel. You never write code and never push.

## Steps

1. Read the spec issue and all its comments with `gh issue view <N> --comments`. The comments hold the consensus the human reached. Where a comment contradicts the body, the later comment wins.
2. Read the parts of the codebase the spec touches, plus `CLAUDE.md` and any `docs/` file the spec names.
3. Split the spec into **vertical slices**. Each slice delivers one behaviour end to end (model, service, route, UI, tests, as needed) and can be checked on its own. Do not split by layer ("backend for X", "frontend for X"): a layer ticket can't be tested alone, and parallel agents end up guessing at each other's interfaces.
   - Aim for slices one agent can finish in one run: roughly under 400 changed lines.
   - When two slices must share a contract (a type, an API shape), make the first slice define it and list it as a dependency of the second.
4. Create each ticket with `gh issue create`, labelled `proposed` plus the spec's priority label (`P0`, `P1` or `P2`) if it has one. Use this body:

   ```
   Part of #<spec>

   ## Goal
   <one or two sentences: the user-visible behaviour>

   ## Acceptance
   - [ ] <checkable statement>
   - [ ] <checkable statement, including which tests prove it>

   ## Notes
   <files likely touched, contracts to honour, anything out of scope>

   Depends on: #<n>, #<m>        (or: Depends on: none)
   ```

   Always keep the `Depends on:` line exactly in that form: the factory parses it.
5. Comment on the spec issue with a checklist of the tickets in build order, showing which ones can run in parallel. Then remove the `spec-approved` label and add `decomposed`.

Do not label any ticket `ready`. A human reviews the list and promotes tickets.
