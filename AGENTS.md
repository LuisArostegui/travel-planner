# Project agent guidance

Travel Planner is a personal trip planner (Vite, React 19, strict TypeScript, Tailwind CSS 4, React Router 8 declarative mode, Zod, Vitest and React Testing Library). It is also a learning project, so changes stay small, explained and verifiable.

## Ground rules

- Keep code and repository docs in English. Interface copy is Spanish and lives only in `src/shared/strings.ts`; components never hard-code copy.
- Start from the ticket (TP-xx) and its acceptance criteria. Read the docs it builds on before changing anything: [vision](docs/vision.md), [user journeys](docs/user-journeys.md), [design foundations](docs/design-foundations.md), [domain model](docs/domain-model.md), [architecture](docs/architecture.md). Decisions D-xx and ticket notes live in the Obsidian vault at `/Users/luisarosteguiruiz/Developer/personal/Obsidian/Proyectos/Travel Planner` (`Wiki/Decisiones y pendientes.md`, `Output/Issues`, `Output/Backlog.md`).
- Respect the folder boundaries in `docs/architecture.md`: `domain` depends on nothing, `persistence` only on `domain`, screens reach data through `useTripRepository()`. Add folders when a feature needs them, not ahead of time.
- Use only the design tokens in `src/index.css` (`@theme`) and the shared class lists in `src/shared/ui.ts`. Tailwind's default palette and type scale are removed on purpose; do not reintroduce them or use arbitrary values for colors, fonts or text sizes.
- The design is approved (TP-03, canvas linked in `docs/design-foundations.md`). Implement it; propose changes explicitly instead of redesigning silently.
- Accessibility is part of done: semantic HTML and real `<form>` elements, visible `:focus-visible` styles, focus moved on navigation, `role="status"` / `role="alert"` for messages, 44 px touch targets, never color alone, `prefers-reduced-motion` respected.
- Validate data at the edges with Zod; domain types come from the schemas.
- Use test-driven development for behavior changes: write the failing test first and run the narrow test (`npx vitest run <file>`). Tests query by role and visible text, never by implementation details.
- Before a PR, run `npm run check` (typecheck, lint, format, tests, build) and report any step that could not run. Keep implementation, local verification, CI state and owner confirmation as separate evidence.
- Preserve unrelated working-tree changes. Work on a branch; commit locally and ask before pushing, opening a PR, merging or deploying.

## Workflow per ticket (Superpowers)

The Superpowers plugin drives the process; the project agents below do the work.

1. `superpowers:using-git-worktrees` or a `feat/tp-xx-…` / `docs/tp-xx-…` branch before writing anything, including the spec or plan. Never commit on `main`.
2. `superpowers:brainstorming` to settle scope and open questions with the owner before anything new.
3. `superpowers:writing-plans` (with `tp-planner`) to turn the ticket into file-disjoint tasks with failing tests first. Save planning tickets as described in the docs workflow (English doc in `docs/`, Spanish notes in the vault).
4. `superpowers:subagent-driven-development` to execute the plan, dispatching each task to the matching `tp-*` agent; `superpowers:test-driven-development` inside every task.
5. `superpowers:systematic-debugging` for any failure before proposing a fix.
6. `superpowers:requesting-code-review` with `tp-reviewer`, then `superpowers:receiving-code-review`.
7. `superpowers:verification-before-completion` (`npm run check` output as evidence), then `superpowers:finishing-a-development-branch`; ask before pushing or opening the PR.

## Agents and model routing

Route selectively to control cost, using the project agents in `.claude/agents/`:

- `tp-planner` (opus) for planning a ticket, architecture or data-model decisions, and splitting work into file-disjoint tasks.
- `tp-explorer` (haiku) for bounded, read-only search and lookups.
- `tp-builder` (haiku) for mechanical execution of a precise spec in assigned files.
- `tp-ui` (sonnet) for building screens and components from the approved design, responsive layout and polish.
- `tp-tester` (sonnet) for tests and QA: Vitest + Testing Library now, Playwright end-to-end from TP-16.
- `tp-reviewer` (sonnet) for independent review; it must not be the agent that built the change.

Rules:

- Run at most two child agents at once, and never two agents on the same files.
- Escalate to a stronger model (opus) only after a concrete failure or ambiguity, not by default.
- Child agents report evidence (commands and output, file:line), not claims.

## Skills

Project skills live in `.claude/skills/` and are pinned in `skills-lock.json` (restore with `npx skills experimental_install`; when adding a skill, copy its upstream LICENSE next to it). Use them when the task matches:

| Skill | Use for |
| --- | --- |
| `travel-planner-design` | This project's design system: route concept, tokens, layout, focus and error rules. Load first for any UI work |
| `frontend-design` | Visual decisions for new screens or components, within the approved design foundations |
| `web-design-guidelines` | Reviewing UI code against Vercel's Web Interface Guidelines |
| `accessibility` | WCAG 2.2 audits and fixes |
| `vercel-react-best-practices` | Writing or reviewing React components for render and bundle performance (skip the Next.js and server-only rules) |
| `react-router` | Routes, navigation and URL params (this app uses declarative mode) |

`travel-planner-design` and `web-design-guidelines` are written for this repo (the latter bundles Vercel's MIT guidelines) and are not in the lock file. Third-party copies keep their license notices; see `.claude/skills/THIRD_PARTY_NOTICES.md` and add a row there for every new skill. User-level skills such as `design-taste-frontend` (tasteskill) target marketing sites; use them only for details, never over `travel-planner-design`.

Add a skill only when a ticket needs it (for example Playwright with TP-16), vet it first (source, installs, contents), install it at project level with `npx skills add <owner/repo> -s <skill> -a claude-code --copy -y`, and list it here.
