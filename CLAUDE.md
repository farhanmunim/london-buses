# CLAUDE.md — londonbuses.org

Static site (vanilla JS ES modules, no framework) served from committed JSON under `data/api/`.
Data is fetched and committed by scheduled GitHub Actions; see README.md for the pipeline and
`data.md` for per-field notes.

## Layout
- `index.html`, `js/app/` — main app (views, map, core)
- `v2.html`, `js/intelligence/` — operator-intelligence prototype, served at `/v2`
- `app/` — the redesigned app (Vite, TypeScript, Preact), built to `/v3/` by `scripts/build-v1.js`; its data comes
  from `scripts/build-v3-data.js`, which runs the `/v2` model (`js/intelligence/data.js`) at build time
- `scripts/` — data fetchers and builders (`npm run <name>`, see package.json)
- `functions/api/` — the two server endpoints (live vehicles, street works)
- `tests/verify-*.mjs` — Playwright suites, run with `npm test` (first time: `npm run test:fixtures`)
- `archive/v1/` — frozen original app; don't change it

## Rules
- Never edit generated data in `data/api/` by hand; change the script that builds it.
- `/v3/`, `/api/v1/` and `app/public/data/` are build output and gitignored. `npm run dev-v3` serves the app with hot reload;
  `npm run typecheck-v3` must pass. Colours, sizes and spacing in `app/` come from `app/src/styles/tokens.css` only.
- Commits from the data bots start with `data:`. Don't use that prefix for code changes.
- Run `npm test` (or the relevant `node tests/verify-<name>.mjs`) before saying a fix works.

## GitHub workflow (issues → fixes → PRs)
Everything goes through GitHub issues and pull requests. Nothing is pushed straight to `main`.
The flow is always: issue → branch → fix → review your own diff → tests pass → PR → merge.

**Raising issues.** When you find a bug, broken data, or tech debt that is outside the task
you're working on, don't fix it on the side. Raise it with `/raise-issue` (or `gh issue create`)
and carry on with the task. Search open issues first (`gh issue list --search "<keywords>"`)
so you don't file a duplicate. Mention the new issue number in your summary.

**Fixing issues.** When asked to fix an issue (locally via `/fix-issue <n>`, or on GitHub via the
`claude` label or an `@claude` comment):
1. Read the issue and its comments; reproduce or locate the problem before changing code.
2. Work on a branch named `claude/issue-<n>-<short-slug>`, never on `main`.
3. Keep the change to what the issue asks. Note anything else you spot as a new issue.
4. Add or update a test in `tests/` when the bug is testable.
5. Open a PR whose body starts with `Fixes #<n>`, then explains the cause, the fix, and how it was tested.
6. Merge only when every step above is done: an issue exists, the work is on its own branch, you have
   read your own diff, the relevant tests pass, and the PR explains cause, fix and testing. Then you may
   squash-merge your own PR. If tests fail or could not be run, the change goes beyond the issue, or
   anything is uncertain, leave the PR open for Farhan and say why. Never merge someone else's PR.
