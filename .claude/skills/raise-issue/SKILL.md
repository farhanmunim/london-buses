---
name: raise-issue
description: Raise a well-formed GitHub issue in this repo for a bug, data problem or tech debt found while working. Use when the user says "raise an issue", "log this", or when you find a problem outside the current task.
allowed-tools: Bash(gh issue list:*), Bash(gh issue create:*), Bash(gh label list:*), Read, Grep, Glob
---

# Raise an issue

Input: a description of the problem (from the user or from what you found). Optional `$ARGUMENTS`.

1. **Check for duplicates.** Run `gh issue list --state open --search "<2-4 keywords>"`.
   If one matches, add what's new as a comment (`gh issue comment <n> --body ...`) instead of filing a new one, and stop.
2. **Gather evidence.** Find the files and line numbers involved. If it's reproducible, write down the exact steps
   (URL path, route number, filter, command). Don't fix anything.
3. **Pick labels:** one of `bug`, `enhancement` or `documentation`. Add `claude-found` if you found it yourself
   rather than the user reporting it.
4. **Create it** with `gh issue create --title "<area>: <short problem>" --label <labels> --body-file -` using this body:

```
## What's wrong
<one or two sentences: what happens vs what should happen>

## Where
- `path/to/file.js:123` — <why this line matters>

## Steps to reproduce
1. ...

## Suggested fix
<the likely cause and approach, if known; say "unknown" if not>

## Notes
<impact, related issues, anything ruled out>
```

5. Reply with the issue number and link. Don't add the `claude` label (that starts an automatic fix);
   leave that choice to the user.
