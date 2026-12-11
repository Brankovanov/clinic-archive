# Conventions: Clinic Archive

These rules apply to every change, human or AI. Read `01-context.md` and `02-implementation-guide.md` first. When a rule here conflicts with a convenient shortcut, the rule wins. When a rule is wrong or missing, propose a change to this file; do not silently diverge.

## 1. Language and wording

- Code, identifiers, comments, commit messages, logs, and docs: English.
- UI text: Bulgarian, only through translation files. Translation keys are English and dot-separated, e.g. `patients.search.placeholder`.
- Bulgarian typography in UI text: „ “ quotes, en dash with spaces for ranges in prose, dates `dd.MM.yyyy`, 24-hour time, time zone `Europe/Sofia`.
- Domain terms use the glossary in `01-context.md`. Do not invent synonyms (use `procedureRecord`, not `operation` or `surgery` for the record).

## 2. TypeScript

- `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`. No `any`; use `unknown` and narrow. No non-null assertions (`!`) outside tests.
- Prefer `type` for data shapes and `interface` for contracts that classes implement.
- Immutable by default (`readonly`, `const`). No mutation of function arguments.
- Errors: use typed error codes (`PermissionDenied`, `NotFound`, `ValidationFailed`, `ConsentMissing`, `Conflict`). Do not return `null` to mean failure.
- Dates: store and pass as ISO-8601 strings in transit. Convert to `Date` or a date library only at the edges. Never use local time zone implicitly.
- No default exports except Angular route components where the framework requires them.

## 3. Naming and file layout

- Files: `kebab-case`. Classes and types: `PascalCase`. Functions and variables: `camelCase`. Constants: `UPPER_SNAKE_CASE`. SQL: `snake_case`, plural table names, `*_id` for foreign keys.
- One concept per file. Suffixes: `.service.ts`, `.repository.ts`, `.handler.ts`, `.component.ts`, `.store.ts`, `.schema.ts`, `.spec.ts`.
- IPC channels: `<domain>:<action>` in lower camel case, e.g. `images:link`. Request and response types live in `packages/shared`.
- Main process layering, strictly one direction: `handler → service → repository`. A repository never calls a service. A handler never contains business rules.

## 4. Angular

- Standalone components, signals for state, new control flow (`@if`, `@for`), `ChangeDetectionStrategy.OnPush` everywhere.
- Feature folders (`features/patients`, `features/images`, `features/calendar`), each with its own routes, components, and store. Shared UI in `shared/ui`.
- Components are presentational where possible. Data comes from a store or service that calls `window.api`. Components never call `window.api` directly.
- No business rules in templates. No logic in constructors beyond injection.
- Forms: typed reactive forms. Validation messages come from translation files.
- Accessibility: every control has a label, full keyboard operation, visible focus, sufficient contrast in light and dark themes, `aria-live` for result counts and toasts. Target WCAG 2.2 AA.
- Light and dark theme through design tokens (CSS variables); no hard-coded colours in components.
- Images in lists use thumbnails only. Full-size images load on demand.

## 5. Electron main process and security

- Never relax the window settings in the implementation guide (section 4). Any change needs written approval.
- Every IPC handler uses the standard wrapper (authenticate, authorize, validate, execute, audit). No exceptions, including "read-only" handlers.
- Validate every input with a zod schema from `packages/shared`. Reject unknown keys.
- SQL: parameterized statements only. No string concatenation of values. Wrap multi-step changes in a transaction.
- Never expose filesystem paths, database rows, or Node objects to the renderer.
- No remote content: no CDN scripts, fonts, analytics, crash reporters, or update pings carrying patient data. Updates come only from the configured update channel.
- Secrets (database key, OAuth tokens, backup passphrase) live in `safeStorage`. Never in code, config files, environment files, logs, or the repository.
- Dependencies: add only when needed, pin exact versions, check the licence and maintenance status, run the audit command before committing. Prefer fewer, well-known packages. Anything that handles encryption, authentication, or image parsing needs a note explaining the choice.

## 6. Data and migrations

- Schema changes are new numbered migration files (`0007_add_follow_up_notes.sql`). Never edit an applied migration.
- Migrations must preserve existing data and be tested against a database filled by the synthetic data generator.
- All primary keys are UUIDv7 text, except `patients.number` (sequential, never reused).
- Soft delete with `deleted_at`. Queries exclude deleted rows by default through the repository layer, not by remembering a `WHERE` clause.
- Clinical text is versioned where specified (medical history). Never overwrite a history entry.
- The audit log is append-only. Nothing in the code base updates or deletes its rows.

## 7. Logging, errors, and privacy

- Use the shared logger. Log levels: `error`, `warn`, `info`, `debug`. Logs go to a local file with rotation.
- **Never log**: names, contact details, notes, history, plan or operative text, image content, file names that include names, tokens, keys. Log IDs, error codes, counts, and durations.
- User-facing error messages are Bulgarian, short, and say what to do next. Technical details go to the log, not the dialog.
- Do not catch errors only to hide them. Either handle meaningfully or let the wrapper convert to a typed error result.

## 8. Testing

- Unit tests for services and pure functions (Vitest). Integration tests for repositories against a real encrypted SQLite file created in a temp directory. End-to-end tests for the main user flows (Playwright for Electron): login, create patient, search, import images, link and unlink, compare, today panel, backup and restore.
- Each permission in the permission table has a test for allowed and denied.
- Each consent rule has a test.
- Test data is synthetic. Never copy real patients, real photos, or realistic personal identifiers (including valid-looking national IDs) into tests.
- Search tests include Cyrillic upper and lower case, multi-word AND queries, and filters combined with text.
- A bug fix starts with a failing test.
- Do not merge with skipped or flaky tests. Fix or remove them.

## 9. Git and change process

- Branch per task: `p3-2-secure-image-protocol` (task ID from the implementation guide).
- Commits: imperative mood, small, in English, with the task ID, e.g. `P3-2: serve images through authenticated protocol`.
- A change description states: what and why, how it was tested, security or privacy impact, and any deviation from the guide.
- Do not commit generated files, builds, local databases, image files, `.env` files, or keys. The repository ignore file must cover them from the first commit.
- Keep changes focused. Refactors that are not needed for the task go in a separate change.

## 10. Rules specifically for AI agents

1. Read the three documents before starting. Re-read the relevant section before each task.
2. Implement exactly the task. Do not add features, screens, settings, or libraries that are not described. If something is missing, write a short proposal and stop.
3. Ask when anything is ambiguous, especially anything touching the open decisions, consent rules, encryption, or the Google Calendar payload.
4. Never invent facts: package names, API shapes, or Google scopes must be checked against current documentation before use. If you cannot verify, say so in the change description.
5. Do not weaken security to make a test or demo pass (for example, disabling `contextIsolation`, widening the CSP, logging payloads for debugging, committing a test key).
6. Use only synthetic data. If you find real patient data anywhere, stop, do not copy it, and tell the human.
7. Show your work: list files changed, tests added, commands run, and results. Do not claim a test passed unless you ran it.
8. Keep documentation current: if you change behaviour described in `docs/ai/`, change the document in the same change.
9. Prefer small, boring, well-tested solutions over clever ones. This application handles sensitive medical data; reliability and clarity matter more than speed.
10. When finishing a phase, run the phase's acceptance criteria and report each one as passed or failed with evidence.

## 11. Pre-merge checklist

- [ ] Task acceptance criteria pass
- [ ] `npm run check` passes (lint, typecheck, tests)
- [ ] New or changed IPC handlers use the standard wrapper and have permission tests
- [ ] No hard-coded UI strings; Bulgarian text in translation files
- [ ] No patient data in logs, fixtures, screenshots, or error messages
- [ ] Migration added and tested if the schema changed
- [ ] Accessibility checked for new UI (keyboard, labels, contrast, dark theme)
- [ ] Documentation in `docs/ai/` updated if behaviour or decisions changed
