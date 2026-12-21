# AGENTS.md

Dashdot is a server dashboard: a Yarn 4 + Turborepo monorepo (`apps/*`, `packages/*`).
Setup, run modes and releasing are in `.github/CONTRIBUTING.md`.

## Checks

CI runs `yarn lint`, `yarn types:check`, `yarn test` and `yarn build`. Make them pass.
Formatting and linting are Biome only (`yarn fix`).

## Commits

Release notes are generated from commit messages, so write them to read well there.

- Use Conventional Commits. `feat` and `fix` appear in the release notes as changes to the
  app, so use them only for real features and bug fixes.
- Dependency bumps, version changes, config and tooling changes (Renovate, CI, Yarn) are `chore`.
- Write the subject for a reader of the release notes: say what changed, not how.
- Mark breaking changes with `!` (`feat(server)!: ...`) and add a `BREAKING CHANGE:` footer.
  They get their own "Breaking Changes" section at the top of the release notes, and only the
  footer text is printed there, under the subject. Use it to explain what breaks and what users
  need to do. The rest of the body is not shown.

## Things to watch out for

- `systeminformation`'s `fsSize` is reimplemented in `packages/host`. Updates to
  `systeminformation` get their own Renovate PR and need manual review.
- In the hardened setup, a privileged agent talks to an unprivileged web server over a
  socket (`apps/server/src/agent`). Keep privileged work in the agent.
