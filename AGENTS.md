# waytowalk (travelai)

Monorepo: `frontend/` (React, Vite, TypeScript, Tailwind, shadcn-ui), `backend/` (Node, Express, TypeScript, MongoDB/Mongoose), `mobile/` (Expo, its own `npm --prefix mobile` install). Product and design decisions live in `docs/` (start with `docs/product-requirements.md`, `docs/design-system.md` and the ADRs in `docs/adr/`).

## Checks

`npm run verify` runs the web checks CI runs. Mobile changes also need `npm --prefix mobile run typecheck` and the relevant `npm --prefix mobile run test:*`.

- Backend tests are an explicit file list in `backend/package.json` (`test` script). A new `*.test.ts` file does not run until it is added to that list.
- Backend unit tests need no Mongo and no provider keys. CI sets placeholder `MONGODB_URI`, `JWT_SECRET` and `GEMINI_API_KEY`; do the same locally.
- Frontend colour and type go through semantic tokens. `npm run ui:check --workspace=frontend` and `ui:contrast` enforce it.

## Software factory

This repo uses [agent-factory](https://github.com/aliffiaz/agent-factory): agents in GitHub Actions hand work to each other through issues, labels and PRs. The wiring is `.github/workflows/factory.yml`. To override a task's default instructions for this repo, add `.github/factory/<task>.md`.
