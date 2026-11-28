# Security & Surface Area Audit

**Date:** 2026-11-27  
**Scope:** Client-only React/Vite Progressive Web App (PWA) running entirely in the user's browser (no server, no backend, no database, no Python runtime).

---

## 1. Credential Boundaries

- **What exists:** Macrocosm is a client-only static web application. It connects to no backend servers, third-party APIs, or databases. The `.gitignore` file explicitly ignores `.env` and `.env.*`. Environment variable access in the repository is limited to Node build/test configuration (`process.env.CI` and `process.env.PW_CHROMIUM_PATH` in `playwright.config.ts`). No client-side environment variables (`import.meta.env.*`) are consumed in `src/`.
- **Unpooled URLs:** *Not Applicable.* Macrocosm has no database, connection pools, or external service connection URLs.
- **Finding:** No credentials, API tokens, or secrets exist or are leaked in source code or git history. No `.env*` files are tracked in version control.
- **Severity:** None
- **Status:** Fixed in this PR (mechanically enforced by `tests/security.test.ts` verifying that `.gitignore` ignores `.env` and `.env.*`, and that no `.env*` files are tracked in git).

---

## 2. Shell & Subprocess Executions

- **What exists:** There is no invocation of Node child processes (`child_process`, `exec`, `spawn`, `execSync`, `fork`) or dynamic JavaScript evaluation (`eval`, `new Function`) anywhere in application source (`src/`) or build scripts (`scripts/`). The only shell scripts in the repository are `scripts/verify.sh` (local verification driver) and `scripts/check-test-edits.sh` (PR test edit checker).
- **`subprocess.run`:** *Not Applicable.* Macrocosm is purely TypeScript, HTML, and CSS; there is no Python code or runtime in the repository.
- **Finding:** Shell and subprocess execution surface in application code is zero. Shell scripts in `scripts/` perform deterministic local tasks without handling untrusted user input.
- **Severity:** None
- **Status:** Fixed in this PR (mechanically enforced by `tests/security.test.ts` asserting that no file under `src/` or `scripts/` contains `child_process`, `execSync`, `spawn(`, `eval(`, or `new Function(`).

---

## 3. CI Permission Boundaries

- **What exists:** `.github/workflows/ci.yml` runs test verification and builds on pushes to `main` and pull requests.
- **Finding:** Previously, the CI workflow omitted a top-level `permissions:` block, allowing the default `GITHUB_TOKEN` to inherit repository default permissions. Additionally, GitHub Actions (`actions/checkout@v6`, `actions/setup-node@v6`, `actions/upload-artifact@v6`) were referenced by major version tags rather than immutable commit SHAs.
- **Severity:** Low
- **Status:**
  - **Fixed in this PR:** Added top-level `permissions: contents: read` to `.github/workflows/ci.yml` (enforced by `tests/security.test.ts`).
  - **Recommendation:** Pin all third-party GitHub Actions to immutable full commit SHAs with inline version tag comments (e.g. `uses: actions/checkout@<sha> # v6.0.0`).

---

## 4. Browser Untrusted Input

- **What exists:**
  1. *Local Storage Deserialization:* `src/ui/store.ts` retrieves player game state from browser `localStorage.getItem('macrocosm.save.v3')`, parses it with `JSON.parse`, and validates it on load via `upgradeSave` (`src/engine/save.ts`) using the Zod `gameStateSchema` (`src/engine/saveSchema.ts`).
  2. *SVG Icon Rendering:* `src/ui/components/Icon.tsx` renders SVGs from the vetted `@iconify-json/game-icons` set via `dangerouslySetInnerHTML`. Previously, an optional `title` attribute string was concatenated directly into the SVG markup: `(title ? `<title>${title}</title>` : '') + icon.body`.
- **Finding:**
  1. Passing unescaped characters (such as `&`, `<`, `>`, `"`) or closing tags (`</title><script>`) to `Icon`'s `title` attribute allowed HTML/SVG markup injection into the DOM.
  2. Unvalidated `JSON.parse` in `src/ui/store.ts` could previously cause runtime errors if local storage was corrupted or modified by hand. Because this data is strictly local to the user's browser, this is a stability and robustness concern rather than an escalation vulnerability.
- **Severity:** Medium (`Icon.tsx` unescaped title injection); Low (`src/ui/store.ts` save deserialization).
- **Status:**
  - **Fixed in this PR:** `src/ui/components/Icon.tsx` now escapes `&`, `<`, `>`, and `"` before embedding the `title` in SVG innerHTML. Unit tests in `tests/security.test.ts` verify that injected `<script>` tags render as inert text rather than DOM elements.
  - **Fixed (#134):** Saves are now schema-validated on load via `upgradeSave` and `gameStateSchema.safeParse` (`src/engine/save.ts`, `src/engine/saveSchema.ts`), rejecting corrupt or malformed local storage saves before they reach `reduce`.
  - **Recommendation:** Implement a strict Content-Security-Policy (CSP) in deployment hosting headers (e.g., `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'`).

---

## 5. Denial List Checks

- **What exists:** The project maintains `tests/purity.test.ts` to ensure engine purity for `src/engine`, `src/content`, and `src/sim` (disallowing `Math.random`, `Date.now`, React imports, UI imports, and browser/IO globals). However, there was no repository-wide deny list check preventing the introduction of dangerous execution primitives or unrestricted `dangerouslySetInnerHTML`.
- **Finding:** Absence of static analysis or guard tests against dangerous Node/browser primitives across application code.
- **Severity:** Low
- **Status:** Fixed in this PR (introduced `tests/security.test.ts`, which asserts that no file in `src/` or `scripts/` contains `child_process`, `execSync`, `spawn(`, `eval(`, or `new Function(`, and enforces an allowlist ensuring `dangerouslySetInnerHTML` is only used in `src/ui/components/Icon.tsx`).

---

## 6. Dependencies & Dependency Scans

- **What exists:** All project dependencies are declared in `package.json` and locked with `package-lock.json`. CI previously did not include an `npm audit` step.
- **Audit Findings (Run Date: 2026-11-27):**
  - **Production Dependencies (`npm audit --omit=dev`):**
    - Total vulnerabilities: 2
    - Severity breakdown:
      - Critical: 0
      - High: 0
      - Moderate: 2 (`@dicebear/initials` <= 9.4.2 via `@dicebear/collection`: SVG injection via unescaped options, GHSA-gcr2-9v8m-gq45)
      - Low: 0
  - **All Dependencies (`npm audit`):**
    - Total vulnerabilities: 6
    - Severity breakdown:
      - Critical: 0
      - High: 0
      - Moderate: 6 (2 in `@dicebear/initials`; 4 in devDependencies `glob` GHSA-3g3m-2fjr-6pw4 and `minimatch` GHSA-g3hv-75wg-m249 via `workbox-build` / `vite-plugin-pwa`)
      - Low: 0
- **Severity:** Low (0 high or critical vulnerabilities; production advisories are moderate and contained to avatar generation).
- **Status:**
  - **Fixed in this PR:** Added an automated `npm audit --omit=dev --audit-level=high` step to `.github/workflows/ci.yml`. This enforces that no high or critical vulnerabilities can be introduced into production dependencies without failing CI.
  - **Recommendation:** Monitor `@dicebear/collection` for an upstream fix for GHSA-gcr2-9v8m-gq45 and update when available.
  - **Recommendation:** In a separate maintenance PR, upgrade `vite-plugin-pwa` and associated Workbox dependencies to remediate the moderate development advisories.
