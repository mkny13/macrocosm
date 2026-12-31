# Check claude.ai runtime reply shapes where replies arrive

**Decision:**
Check the shape of replies from the claude.ai page runtime (`window.claude`) at the boundary where replies arrive: inside `getSample()` in `src/llm/sample.ts` (for `sample`) and inside `getCapability('assets')` in `src/ui/runtime.ts` (for `assets.upload`). Do not record fixtures from the live service or run a scheduled contract check against it in CI. Also type test fakes in `tests/llm/` against `Sample` without `as unknown as Sample` casts so compiler checks catch drift between fakes and the runtime contract.

**Why:**
The claude.ai page runtime only exists inside a signed-in claude.ai session, so CI cannot call it or record responses from it without storing and maintaining a live login—which we will not add. Checking reply shapes at the runtime boundary means any play session on claude.ai immediately logs a `[claude runtime]` warning (which `src/ui/feedback/errors.ts` captures into feedback notes) without leaking reply text, prompts, or note contents.

**Alternatives:**
- Record fixtures from a manual claude.ai session and commit them. Rejected: fixtures still go stale silently when the upstream runtime changes, and there is no automated way to refresh them in CI.
- Run a scheduled CI job against claude.ai using a stored session cookie/login. Rejected: requires credentials and brittle browser automation for a service that has no public API contract outside the artifact host.

**By:** mkny13/macrocosm#627
