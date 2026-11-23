---
name: web-design-guidelines
description: Review UI code against Vercel's Web Interface Guidelines. Use when asked to review a UI, audit design or UX, or check screens and components against interface best practices.
argument-hint: <file-or-pattern>
---

# Web Interface Guidelines review

Written for this project. The rules come from Vercel's Web Interface Guidelines, bundled in [references/command.md](references/command.md) (MIT, notice in [references/LICENSE](references/LICENSE)), pinned to upstream commit `434b7f91364665f2f733b310ec54809bf8f37937`.

## Steps

1. Read [references/command.md](references/command.md). Do not fetch rules from the network.
2. Read the files or pattern the user named; if none, review the current diff (`git diff main...HEAD`), or ask.
3. Apply every rule in the guidelines, together with `travel-planner-design` (project rules win when they conflict).
4. Report findings in the terse `file:line` format the guidelines specify. Where they say `$ARGUMENTS`, use the files under review.

## Updating the snapshot

1. `gh api repos/vercel-labs/web-interface-guidelines/commits/main --jq .sha`
2. Download `command.md` and `LICENSE` from that commit into `references/`, review the diff, and update the commit above.
