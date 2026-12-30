## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

## Deployment & collaboration

- **Hosting**: Cloudflare Pages connected to GitHub (`Kriasua/BodyHealth_Manager`).
  - **Build command**: `npm run build`
  - **Build output directory**: `dist`
  - **Functions**: `functions/` (stateless `/api` proxy; no server-side environment variables required because API keys are client-side BYOK).
- **Release flow**: Use feature branches and Pull Requests into `main` rather than pushing directly to `main`.
  - Opening or updating a PR automatically triggers a Cloudflare Pages Preview deployment for testing (including on iOS Safari).
  - Merging a PR into `main` automatically triggers the Production deployment; do not rely on manual `wrangler pages deploy` for normal releases.
- **Pre-PR checks**: Run `npm run typecheck` and `npm run test` before opening or merging a PR.
