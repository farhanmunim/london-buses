---
name: fix-issue
description: Fix a GitHub issue in this repo end to end - read it, fix it on a branch, test, and open a PR for review. Use when the user says "fix issue 12", "/fix-issue 12", or "work on #12".
allowed-tools: Bash(gh issue view:*), Bash(gh issue comment:*), Bash(gh pr create:*), Bash(git checkout:*), Bash(git switch:*), Bash(git add:*), Bash(git commit:*), Bash(git push:*), Bash(git status:*), Bash(git diff:*), Bash(npm test:*), Bash(npm run:*), Bash(node tests/*), Read, Edit, Write, Grep, Glob
---

# Fix an issue

`$ARGUMENTS` is the issue number.

1. `gh issue view $ARGUMENTS --comments`. If the issue is unclear or the fix would be a judgement call
   (design, data source, anything hard to undo), comment with your questions and stop.
2. `git switch main && git pull`, then `git switch -c claude/issue-$ARGUMENTS-<short-slug>`.
3. Locate the cause first and confirm it (reproduce, or point to the exact line). Then make the smallest change that fixes it.
4. Add or update a test in `tests/` if the bug is testable. Run `npm test` (or the relevant suite) and fix failures you caused.
5. Commit with a message like `fix(<area>): <what> (#$ARGUMENTS)`. Push the branch.
6. `gh pr create --base main --title "<same as commit>" --body-file -` with:

```
Fixes #<n>

## Cause
## Fix
## Testing
```

7. Reply with the PR link. Don't merge. If you spotted unrelated problems, raise them with `/raise-issue`.
