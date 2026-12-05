# Contributing and release controls

## Local validation

Use Node.js 20.19 or newer. Install dependencies and enable the repository's pre-commit hook once per clone:

```bash
npm ci
git config core.hooksPath .githooks
```

The hook runs `npm run validate` before every commit. Backend validation includes ESLint, JavaScript syntax checks, and the Node test suite. A failing command blocks the commit. Do not bypass the hook with `--no-verify`.
On Git Bash/macOS/Linux, make the hook executable with `chmod +x .githooks/pre-commit` if Git does not preserve the executable bit.

## Protecting `main`

In the GitHub repository settings, create a branch protection rule or ruleset targeting `main`:

- Require a pull request before merging; require at least one approval.
- Dismiss stale approvals and require approval of the most recent reviewable push.
- Require the `Validate backend` status check from the `CI` workflow.
- Require the branch to be up to date before merging.
- Block force pushes and branch deletion.
- Do not allow administrators or repository roles to bypass the rules.

The rule must be enabled for everyone with write access. Verify it by attempting a direct push with a test branch/account that has ordinary write access.

## Production deployment

Disable any provider's automatic deploy-on-push integration. Configure a provider-specific deployment job that depends on successful validation and uses a GitHub Actions `production` environment. Restrict that environment to `main`, require the appropriate reviewer(s), and store deployment credentials as environment secrets, not repository files. The hosting provider is not specified in this repository, so the deploy job and credentials must be configured when the provider is chosen; until then, this repository does not deploy automatically.

Keep pull-request CI free of production secrets. Run provider/database/payment integration checks in a separate staging environment before enabling production releases.
