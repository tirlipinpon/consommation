## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in tirlipinpon/consommation. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one GLOSSARY.md and docs/adr/ at the repo root. See `docs/agents/domain.md`.

## Branches

Feature and issue work is pushed on its own branch and opened as a pull request into `develop`. Do not push that work directly to `develop`.

`release` is the branch Azure deploys. Update it with a pull request from `develop` when a version is ready to ship. Do not start feature work from `release`, and do not push directly to it.

`develop` is the default branch. `main` is not the integration branch and not the deploy branch.
