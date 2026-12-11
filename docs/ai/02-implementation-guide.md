# Implementation Guide: Clinic Archive

Prerequisites: read `01-context.md` and follow `03-conventions.md`. This guide says what to build and in which order. Each task has acceptance criteria. A task is finished only when its criteria pass and the definition of done in section 11 is met.

## 1. Rules for the implementing agent

1. One task per change. Keep changes small and reviewable.
2. Do not skip ahead. A phase starts only when the previous phase's acceptance criteria pass.
3. If a task depends on an open decision (context, section 8), stop and ask.
4. Write tests with the code, not after.
5. Never commit secrets, real patient data, or real images.
6. When you must deviate from this guide, write the reason in the change description and update this file.

## 2. Repository layout

```
clinic-archive/
  apps/
    desktop/            Electron main process, preload, IPC handlers, services
    renderer/           Angular application (UI only)
  packages/
    shared/             Types, zod schemas, IPC contract, constants (used by both)
  docs/ai/              01-context.md, 02-implementation-guide.md, 03-conventions.md
  tools/
    synthetic-data/     Generator for fake patients and placeholder images
  e2e/                  Playwright end-to-end tests
```

Use npm workspaces. Do not introduce a monorepo framework unless asked.

## 3. Stack

| Concern | Choice |
|---|---|
| Shell | Electron (decided) |
| Packaging | electron-builder or Electron Forge (pick one in P0-6); signed installers for Windows and macOS, macOS notarization |
| UI | Angular (current stable), standalone components, signals, OnPush, Angular Material |
| i18n | Transloco, default language `bg` |
| DB | SQLite via a SQLCipher-compatible driver (e.g. `better-sqlite3-multiple-ciphers`; verify cipher mode at implementation time) |
| Migrations | Plain numbered SQL files, applied in a transaction, tracked in a `schema_migrations` table |
| Validation | zod, shared schemas in `packages/shared` |
| Passwords | Argon2id (`argon2` package) |
| Secrets | Electron `safeStorage` (OS keychain backed) |
| Images | `sharp` (thumbnails, orientation), `exifr` (capture date), SHA-256 content hashing |
| IDs | UUIDv7 for all primary keys except `patients.number` |
| Tests | Vitest (unit, integration), Playwright (end-to-end) |

## 4. Process model and IPC

- Electron settings: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`. Deny all navigation and `window.open`. Strict Content-Security-Policy; no remote scripts, fonts, or images.
- The preload script exposes one object through `contextBridge`: `window.api`, typed from `packages/shared`.
- IPC channels are named `<domain>:<action>`, e.g. `patients:search`, `images:link`, `appointments:today`.
- Every handler is built with a wrapper that does, in this order: (1) authenticate the session, (2) check the permission for the role, (3) validate input with zod, (4) run the service, (5) write the audit entry, (6) return a typed result or a typed error.
- Handlers return `{ ok: true, data } | { ok: false, error: { code, message } }`. Never throw across IPC.
- Services contain business rules and call repositories. Repositories contain SQL only. The renderer never sees SQL, file paths, or database rows that are not part of the contract.

Roles and permissions are a single table in `packages/shared` (`permissions.ts`), for example `patient.read`, `patient.write`, `image.export`, `user.manage`, `data.erase`, `backup.manage`, `audit.read`.

## 5. Database schema (v1)

Timestamps are ISO-8601 UTC text. Dates without time are `YYYY-MM-DD` text. Every clinical table has `created_at`, `updated_at`, `created_by`, `deleted_at` (soft delete). Enable `PRAGMA foreign_keys = ON`.

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, login TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('surgeon','nurse','admin')),
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);

CREATE TABLE patients (
  id TEXT PRIMARY KEY, number INTEGER NOT NULL UNIQUE,
  full_name TEXT NOT NULL, birth_date TEXT, sex TEXT,
  phone TEXT, email TEXT, address TEXT, notes TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id),
  deleted_at TEXT
);

CREATE TABLE consents (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patients(id),
  scope TEXT NOT NULL CHECK (scope IN ('clinical','education','marketing')),
  granted INTEGER NOT NULL, granted_at TEXT, withdrawn_at TEXT,
  document_ref TEXT, created_at TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id)
);

CREATE TABLE medical_history_entries (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patients(id),
  category TEXT NOT NULL CHECK (category IN ('allergy','medication','condition','surgery','note')),
  details TEXT NOT NULL, supersedes_id TEXT REFERENCES medical_history_entries(id),
  recorded_at TEXT NOT NULL, recorded_by TEXT NOT NULL REFERENCES users(id)
);

CREATE TABLE procedure_types (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT, deleted_at TEXT
);
CREATE TABLE procedure_type_angles (
  id TEXT PRIMARY KEY, procedure_type_id TEXT NOT NULL REFERENCES procedure_types(id),
  name TEXT NOT NULL, sort_order INTEGER NOT NULL
);

CREATE TABLE procedure_records (
  id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patients(id),
  procedure_type_id TEXT NOT NULL REFERENCES procedure_types(id),
  performed_on TEXT, surgeon_id TEXT REFERENCES users(id),
  plan TEXT, operative_notes TEXT, outcome TEXT, complications TEXT,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','done','cancelled')),
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), deleted_at TEXT
);

CREATE TABLE follow_ups (
  id TEXT PRIMARY KEY, procedure_record_id TEXT NOT NULL REFERENCES procedure_records(id),
  interval_label TEXT NOT NULL, due_on TEXT, done_on TEXT, notes TEXT
);

CREATE TABLE images (
  id TEXT PRIMARY KEY, sha256 TEXT NOT NULL, original_path TEXT NOT NULL, thumb_path TEXT NOT NULL,
  width INTEGER, height INTEGER, mime TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('before','after','followup','reference','intraop')),
  angle TEXT, captured_on TEXT, notes TEXT,
  patient_id TEXT REFERENCES patients(id),
  procedure_record_id TEXT REFERENCES procedure_records(id),
  procedure_type_id TEXT REFERENCES procedure_types(id),
  created_at TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), deleted_at TEXT
);  -- all three links are nullable on purpose; any combination is valid

CREATE TABLE image_tags (image_id TEXT NOT NULL REFERENCES images(id), tag TEXT NOT NULL, PRIMARY KEY (image_id, tag));

CREATE TABLE image_annotations (
  id TEXT PRIMARY KEY, image_id TEXT NOT NULL REFERENCES images(id),
  type TEXT NOT NULL, data_json TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id)
);

CREATE TABLE appointments (
  id TEXT PRIMARY KEY, patient_id TEXT REFERENCES patients(id), contact_label TEXT,
  type TEXT NOT NULL CHECK (type IN ('consultation','exam','surgery')),
  starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled', google_event_id TEXT, last_synced_at TEXT,
  created_at TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), deleted_at TEXT
);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY, at TEXT NOT NULL, user_id TEXT NOT NULL,
  action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT, details_json TEXT,
  prev_hash TEXT, hash TEXT NOT NULL
);  -- append-only; hash = SHA-256(prev_hash + row content) for tamper evidence
```

Add indexes on foreign keys, `patients.number`, `images(kind, angle, captured_on)`, `appointments(starts_at)`. Triggers or service code must prevent updates and deletes on `audit_log`.

## 6. Search

- Use SQLite FTS5 with the `unicode61` tokenizer (`remove_diacritics 2`), which case-folds Cyrillic. Do not rely on `LIKE` for Cyrillic case-insensitivity.
- Two indexes: one for patients (name, number, procedure names, allergies, medications, previous surgeries, plan, notes) and one for images (kind label, angle, date, procedure, patient name and number, tags).
- Query semantics: split on whitespace, AND all terms, prefix match on the last term.
- Combine FTS results with structured filters in SQL. Filters are listed in `01-context.md` section 4.
- Keep indexes in sync inside the same transaction as the data change.
- Highlighting and "which hidden field matched" are computed in the service, not in the UI.

## 7. Authentication, authorization, audit

- First run creates the admin account. Passwords hashed with Argon2id. Auto-lock after inactivity (default 10 minutes, configurable); the lock screen requires the password again.
- A session lives in the main process only. The renderer holds no tokens.
- Audit entry for every patient-data read (open dossier, view image, export), write, login, failed login, permission denial, backup, restore, erasure. Details must not contain clinical text, only IDs and field names.
- The audit view (admin only) filters by user, patient, action, date.

## 8. Images

1. **Import**: copy the file into `<userData>/images/originals/<ab>/<sha256>.<ext>` (content-addressed; duplicates detected by hash), set the file read-only, read the capture date from EXIF (fall back to file date), generate a thumbnail (about 480 px long edge) and a viewer-size derivative into `<userData>/images/derived/`. Apply EXIF orientation to derivatives. Strip metadata from all derivatives.
2. **Serve**: the renderer requests images through a custom protocol handled in the main process (`clinic-image://<id>/<size>`), which checks the session and permission and writes an audit entry for full-size views. Never expose file paths.
3. **Link**: link and unlink are metadata updates only. Allow any combination of patient, procedure record, and procedure type, including none.
4. **Consent**: attaching a photo to a patient without active `clinical` consent shows a warning. Export, sharing, and educational or marketing use are blocked unless the matching consent scope is granted.
5. **Export**: PDF or image of a comparison, with an anonymized option (crop or blur) and metadata stripped.
6. **Encryption at rest**: depends on open decision 2 in the context file; implement behind an interface so it can be switched on without changing callers.

## 9. Calendar and Google Calendar

- Local appointments are the source of truth. Google sync is optional and can be disabled.
- OAuth 2.0 for installed apps: system browser, loopback redirect, PKCE. Store refresh tokens with `safeStorage`. Use the narrowest scope that allows managing a dedicated calendar owned by the app (verify the current scope names in Google's documentation before implementing).
- Event title format: `<Type in Bulgarian> – пациент №<number>`. Never include names, procedure names, notes, or contact details. Location empty, description empty.
- One-way sync: create, update, and cancel events from the app. Store `google_event_id` and `last_synced_at`. Retry with backoff; show sync status in the UI; failures never block local work.
- Two-way sync is out of scope for v1.

## 10. Phases and tasks

Estimates are for one developer part-time. Each task lists acceptance criteria (AC).

### Phase 0: Foundations
- **P0-1** Workspace, TypeScript strict config, lint, format, CI script. AC: `npm run check` runs lint, typecheck, and tests and passes on a clean clone.
- **P0-2** Electron shell with secure defaults, preload bridge, typed `window.api`, one example round trip (`app:ping`). AC: a test proves the renderer cannot access Node APIs.
- **P0-3** Angular app shell with Material, Transloco (`bg`), routing, layout matching the prototype navigation. AC: every visible string comes from the translation file.
- **P0-4** Encrypted SQLite, key from `safeStorage`, migration runner, first migration from section 5. AC: opening the DB file with a plain SQLite client fails; migrations are idempotent.
- **P0-5** Synthetic data generator (patients, history, procedures, placeholder images). AC: produces a reproducible dataset from a seed; no real data anywhere.
- **P0-6** Packaging for Windows and macOS, including code signing and macOS notarization. AC: an installer for each OS is produced, installs on a clean machine, and the app starts. Build both in CI.

### Phase 1: Security core and patients
- **P1-1** First-run setup, login, lock screen, auto-lock, roles, permission table. AC: nurse cannot reach admin functions; tests cover each permission.
- **P1-2** Audit log with hash chain and the admin audit view. AC: modifying a past row is detected by a verification function.
- **P1-3** Patient CRUD with soft delete, sequential number assignment. AC: numbers are unique and never reused.
- **P1-4** Consents per scope with history. AC: withdrawing a consent is recorded, not overwritten.
- **P1-5** Medical history, versioned. AC: editing creates a new version; the previous one remains readable.
- **P1-6** Patient list and the advanced search (context section 4, item 2) with FTS5 and filters. AC: the demo's example searches (e.g. "ринопластика пеницилин") return the same patients; Cyrillic case-insensitivity covered by tests.

### Phase 2: Procedures and the start page
- **P2-1** Procedure type catalogue with standard angle sets. AC: CRUD, ordering of angles.
- **P2-2** Procedure records, follow-ups, dossier screen with overview, history, procedures. AC: a full dossier can be created from consultation to follow-up.
- **P2-3** Appointments (local) with week view. AC: create, move, cancel; times in `Europe/Sofia`.
- **P2-4** Start page "Today" panel (context section 4, item 1). AC: lists today's appointments by time, opens the dossier when one exists, shows "No dossier" otherwise.

### Phase 3: Image catalogue
- **P3-1** Import pipeline (section 8.1) with drag-and-drop and bulk import. AC: duplicates detected; EXIF date used; derivatives have no metadata.
- **P3-2** Secure image protocol and viewer. AC: no file path ever reaches the renderer; full-size views are audited.
- **P3-3** Linking UI with all optional links. AC: an image with no links is valid and findable.
- **P3-4** Catalogue screen: grid, detail view, tags, search, and filters (context section 4, item 3). AC: demo example queries behave the same.
- **P3-5** Angle slots per procedure type with "missing view" indicators on a procedure record.
- **P3-6** Consent checks (section 8.4). AC: export blocked without matching consent.

### Phase 4: Image tools
- **P4-1** Before/after viewer with slider, synchronized zoom and pan, follow-up interval switch.
- **P4-2** Patient photo timeline across follow-ups.
- **P4-3** Non-destructive annotations and measurements. AC: original file hash unchanged after annotating.
- **P4-4** Export to image and PDF with anonymize option. AC: exported files carry no EXIF; blocked without consent.

### Phase 5: Backup and recovery
- **P5-1** Scheduled encrypted snapshot of database and images (consistent snapshot, e.g. SQLite backup API). AC: restore on an empty profile reproduces all data and passes an integrity check.
- **P5-2** Targets: second local drive and an EU cloud bucket. Backup health indicator in the UI.
- **P5-3** Restore workflow with a documented runbook. AC: restore drill documented and tested.

### Phase 6: Google Calendar
- **P6-1** OAuth flow and token storage. **P6-2** One-way sync with the privacy-safe event format. **P6-3** Status, errors, retry. AC: no personal data in any outgoing event (test asserts exact payloads).

### Phase 7: Compliance and hardening
- **P7-1** Retention rules, patient data export, permanent erasure (admin only, audited).
- **P7-2** Security review: IPC surface, CSP, dependency audit, file permissions, log scrubbing.
- **P7-3** Code signing and auto-update channel.
- **P7-4** User guide (Bulgarian) and admin runbook (backup, restore, new machine).
- **P7-5** Run the compliance checklist from the implementation plan. AC: every item ticked before any real patient is entered.

## 11. Definition of done (every task)

1. Acceptance criteria pass, with automated tests.
2. `npm run check` passes.
3. No new user-visible string outside the translation files.
4. No patient data in logs, fixtures, or screenshots.
5. New IPC handlers use the standard wrapper (auth, permission, validation, audit).
6. Migrations included for schema changes; existing data survives.
7. Relevant docs in `docs/ai/` updated.
