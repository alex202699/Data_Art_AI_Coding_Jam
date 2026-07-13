---
name: add-frontend-screen
description: Scaffold a new single-page-app screen in the Ticket Tracker Next.js frontend — a client component in the right route group, wired to the Redux store and the apiFetch helper, with proper loading/empty/success/error states and client-side navigation. Use when adding a page/view (board, ticket detail, team or epic management, etc.).
---

# Add a frontend SPA screen

Build screens the same way the auth/board screens are built. The app is a **single-page app** — keep navigation client-side. Work under the `frontend-nextjs-specialist` agent and follow `CLAUDE.md`. Match the reference wireframes in `.claude/requirements/`.

## 1. Pick the route group

Route-group parens don't change the URL; they pick the layout:

- **`frontend/src/app/(app)/<route>/page.tsx`** — protected. Gets the header + auth gate from `(app)/layout.tsx` (redirects to `/login` when unauthenticated). Use for board / tickets / teams / epics.
- **`frontend/src/app/(auth)/<route>/page.tsx`** — public, centered-card layout from `(auth)/layout.tsx`. Use for auth-style screens.

## 2. Write the component

- Start with `"use client";` — every interactive screen is a client component.
- **Navigation**: `next/link` and `useRouter()` from `next/navigation`. Never `<a href>` or `window.location` for in-app routes (full reload = breaks the SPA).
- **Auth/user**: `useAuth()` from `@/app/providers` (`{ user, loading, login, logout, refresh }`).
- **Global/persisted state**: typed hooks `useAppSelector` / `useAppDispatch` from `@/store/hooks`; add slice state under `@/store/` (persisted UI prefs go in `uiSlice.ts` — remember only `ui` is whitelisted for persistence).
- **Data**: call the backend through `apiFetch` (`@/lib/api`) or a typed wrapper like `@/lib/auth.ts`. Catch `ApiError` (has `.status`) for status-specific messaging. Keep fetch logic in one place, not scattered per component.
- **Required states**: render distinct **loading**, **empty**, **success**, and **error** UI for anything that hits the network (spec requirement).

## 3. Style

- Use the CSS custom properties + classes in `frontend/src/app/globals.css` (`--fg`, `--border`, `--radius`, `.auth-card`, `.field`, `.btn`, `.app-header`, …). Add a token/class there rather than hard-coding hex values inline.
- No CSS framework and no CSS-in-JS — plain CSS with variables. Low-specificity class selectors; accessible labels (`htmlFor`), focus states, semantic elements.

## 4. Nav tab (if top-level)

If the screen is a primary section, add it to the `TABS` array in `frontend/src/components/AppHeader.tsx` so it appears in the header.

## 5. Test + verify

- Add a Vitest + Testing Library test under `frontend/src/**/__tests__/` (see `frontend/src/app/__tests__/login.test.tsx`): wrap the component in `<Provider store={makeStore()}>` (from `@/store/store`) and mock `@/lib/*` API calls.
- `cd frontend && npm run typecheck && npm test`. Frontend `tsc` is intentionally not run by the edit hook (stale `.next/types`), so run it yourself; a full `npm run build` is the definitive type check.
