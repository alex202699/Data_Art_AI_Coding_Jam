# Ticket Tracker — engineering guidelines

Instructions Claude should follow when writing code in this repo. These complement the specialist agents in [.claude/agents/](.claude/agents/) and the spec in [.claude/requirements/](.claude/requirements/). Prettier + the typecheck/test hooks enforce mechanics; this file covers judgment the tools can't.

## General

- **TypeScript, not JavaScript.** New backend/frontend code is `.ts`/`.tsx`. Don't add plain `.js` source.
- **Match surrounding style** over personal preference; Prettier owns formatting (2-space, double quotes, semicolons, trailing commas) — don't hand-format.
- **Small, single-purpose modules and functions.** If a function needs a comment to explain a block, that block usually wants to be its own named function.
- **Comment the "why", not the "what".** The code says what; comments explain intent, constraints, and non-obvious tradeoffs.
- **No dead code, no speculative abstraction.** Build for the current requirement; don't add generic layers ahead of a second real use case.

## JavaScript / TypeScript best practices

- **Type honestly.** No `any` to silence the compiler — use precise types, `unknown` + narrowing, or generics. Let inference work; annotate exported/public signatures and function boundaries.
- **`const` by default**, `let` only when reassigned, never `var`.
- **Prefer immutability.** Don't mutate function arguments or shared objects; return new values. Use `readonly`/`as const` where it clarifies intent.
- **Async: always `async/await`, never floating promises.** `await` or explicitly `void` every promise; wrap awaited I/O in `try/catch` and surface errors (backend: through the `asyncHandler` + error middleware, not swallowed).
- **Strict equality (`===`/`!==`).** Reserve `==`/`!=` only for the deliberate `== null` (null-or-undefined) check.
- **Guard clauses over deep nesting.** Validate and return early; keep the happy path at the left margin.
- **Narrow at boundaries.** Validate all external input (request bodies, query params, env) with Zod at the edge; trust typed data internally. Never trust client-side validation alone.
- **ESM only** (`import`/`export`), matching `"type": "module"`; include the `.js` extension in relative backend imports as the existing code does.
- **Errors are `Error` instances** (or subclasses like `EmailTakenError`), never thrown strings; catch narrowly and let unexpected errors bubble to the central handler.
- **No secrets in source.** Read config from `process.env`; secrets live in `.env` (gitignored). The pre-commit guard hook enforces this.
- **Prefer built-ins and existing helpers** (`apiFetch`, the `pg` pool, `asyncHandler`) over re-implementing or adding dependencies.

## React / Next.js best practices

- **Server Components by default; `"use client"` only when needed** (state, effects, event handlers, browser APIs). Keep client components as leaves.
- **Client-side navigation only** — `next/link` and `useRouter`; never `<a href>` or `window.location` for in-app routes (this is a SPA — see the frontend agent).
- **Rules of Hooks:** hooks at the top level only; complete, correct dependency arrays — don't disable the lint rule to hide a missing dep, fix the dependency.
- **Derive, don't duplicate, state.** Compute from existing state/props during render instead of syncing via effects. Reserve `useEffect` for real external side effects.
- **Stable keys** for lists (entity id, never array index when the list reorders).
- **Every async UI path renders loading, empty, success, and error states** (spec requirement).
- **Keep data-fetching in one place** (`apiFetch`/the auth API), not scattered `fetch` calls per component.

## CSS best practices

- **Use the design tokens.** Colors/spacing/radius come from the CSS custom properties in [globals.css](frontend/src/app/globals.css) (`--fg`, `--bg`, `--border`, `--radius`, …) — add a variable rather than hard-coding a new hex value in a rule.
- **Class-based, semantic selectors.** Style with classes (`.auth-card`, `.app-header`); avoid ID selectors and deep descendant chains. Keep specificity low and flat.
- **No `!important`** except a documented, unavoidable override.
- **Mobile-first and fluid.** Relative units (`rem`, `%`, `fr`, `min/max`), Flexbox/Grid for layout; `max-width` on containers instead of fixed widths. Wide content scrolls inside its own container — the page must never scroll horizontally.
- **Respect the layers.** Global element/reset styles and shared components live in `globals.css`; keep component-specific rules grouped and commented by section as it's done today.
- **Accessibility:** visible focus states, sufficient color contrast, real labels tied to inputs (`htmlFor`), and semantic elements (`<button>`, `<nav>`, `<main>`) over `<div>` soup.
- **Don't reach for a CSS framework or CSS-in-JS library** — the app uses plain CSS with variables; stay consistent unless we decide otherwise.
