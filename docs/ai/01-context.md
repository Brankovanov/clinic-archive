# Project Context: Clinic Archive (Клиничен архив)

Read this file first. It explains what is being built, for whom, and which decisions are already made. The companion files are `02-implementation-guide.md` (how to build it, in phases) and `03-conventions.md` (how code must be written). If these files conflict with a request, stop and ask the human; do not guess.

## 1. Product summary

A desktop application for a small plastic surgery practice. It stores patient dossiers, procedure records, medical history, and a catalogue of clinical photos (before, after, follow-up, intra-operative, reference), with search, comparison tools, an appointment calendar, and optional one-way sync to Google Calendar.

- **Practice size:** one surgeon, one nurse, one location. Multi-user and multi-site support is out of scope for v1, but the code must not make it impossible later (see the service-layer rule in the conventions).
- **Deployment:** desktop-first. Data lives on a machine in the clinic. The internet is used only for Google Calendar and for off-site encrypted backup.
- **UI language:** Bulgarian (`bg`). Code, comments, commit messages, and these docs are in English.
- **Reference prototype:** an interactive Bulgarian demo exists and is the visual and behavioural reference for the screens listed in section 4. It is illustrative, not production code. Do not copy its code; reproduce its behaviour.

## 2. Users and roles

| Role | Who | Can do |
|---|---|---|
| `surgeon` | The surgeon | Everything clinical: patients, history, procedures, images, calendar, exports |
| `nurse` | The nurse | Read and write clinical data and images, manage appointments. Cannot manage users, run permanent erasure, or change backup settings |
| `admin` | Technical owner (may be the surgeon's account) | Users, backups, restore, retention, permanent erasure, audit log review |

Every action is performed by a named user. There are no shared accounts.

## 3. Domain glossary

- **Patient**: a person receiving care. Has an internal number (shown as `№1042`), demographics, contacts, consents.
- **Dossier**: everything about one patient: demographics, consents, medical history, procedure records, images, appointments.
- **Medical history entry**: versioned record of allergies, medications, previous surgeries, conditions, notes. Never overwritten; a change creates a new version.
- **Procedure type**: an entry in the practice catalogue (e.g. rhinoplasty). Has a standard set of photo angles and optional reference images that belong to the procedure, not to any patient.
- **Procedure record**: one patient's instance of a procedure type: date, surgeon, plan, operative notes, outcome, complications, follow-ups.
- **Follow-up**: scheduled or completed check after a procedure (2 weeks, 3 months, 1 year).
- **Image**: a photo file plus metadata: kind (`before`, `after`, `followup`, `reference`, `intraop`), angle, capture date, tags, notes, and three optional links (patient, procedure record, procedure type).
- **Consent**: per patient and per scope (`clinical`, `education`, `marketing`). Controls how images may be used.
- **Appointment**: a time slot with a patient (or a not-yet-registered contact), a type (`consultation`, `exam`, `surgery`), and an optional Google Calendar event ID.

## 4. Behaviours fixed by the prototype

These are requirements, not suggestions.

1. **Start page** shows a "Today" panel with the day's appointments sorted by time. Each shows time, type, patient name and procedure. If the patient has a dossier, a button opens it; otherwise it shows "No dossier". A button opens the full week calendar.
2. **Patient search** matches all whitespace-separated words against all patient and clinical text fields (name, number, age, procedure, dates, allergies, medications, previous surgeries, plan, notes). All words must match (AND). Results highlight matches and show which hidden field matched. Filters combine with text: procedure, age range, has allergies, education consent, operation date range.
3. **Image catalogue** is one library for all images. Search covers kind, angle, date, procedure, patient name or number, and tags. Filters: kind, angle, procedure, link state (linked to patient, procedure only, unlinked).
4. **Image links are optional.** An image may link to a patient, a procedure record, a procedure type, any combination, or nothing. Links can be changed at any time without touching the file.
5. **Before/after comparison** has a slider overlay and a switch between follow-up intervals. Originals are never modified.
6. **Calendar** shows a week view. Google Calendar receives only the patient number and appointment type (e.g. `Консултация – пациент №1042`), never names or procedure details.
7. **Security screen** documents the protections in section 6 for the surgeon.

## 5. Architecture decisions

| Topic | Status | Decision |
|---|---|---|
| Deployment | Decided | Desktop-first, local data |
| UI | Decided | Angular (standalone components, signals) + Angular Material |
| Desktop shell | Decided | Electron (pure TypeScript), chosen over Tauri, Avalonia (C#) and NativePHP |
| Target platforms | Decided | Windows and macOS, both supported from the start |
| Database | Decided | SQLite, encrypted (SQLCipher-compatible) |
| Images | Decided | Managed folder, originals immutable, derived thumbnails |
| Calendar | Decided | Google Calendar, one-way (app → Calendar) first |
| Backup | Decided | Scheduled encrypted snapshot to a second drive and an EU cloud bucket |
| Data access | Decided | All persistence behind a repository/service layer so a hosted API could replace it later |

## 6. Non-negotiable data protection rules

This is special-category health data under GDPR (Article 9). Clinical photos are among the most sensitive data the practice holds.

1. Encrypted database; key stored through the OS keychain, never in plain files or in the repository.
2. The renderer process never accesses the filesystem or database directly. All access goes through a typed, validated IPC API in the main process, which enforces permissions.
3. Every read and write of patient data is written to an append-only audit log (who, what, when).
4. Logs, error reports, analytics, test fixtures, and screenshots never contain real patient data. Use synthetic data only.
5. No network requests carry patient data except the encrypted backup and the minimal Google Calendar payload (section 4, item 6).
6. Image export is gated by the patient's consent scope. Exported files have EXIF/GPS metadata stripped.
7. Originals are immutable. Annotations are stored as data and rendered on top.
8. Deletion is soft by default. Permanent erasure is a separate, audited, admin-only function (GDPR erasure requests).
9. The practice, not the developer, is the data controller. The app provides safeguards; the practice must confirm its own GDPR obligations (processing register, impact assessment) before using real data.

## 7. Locale rules

- UI text in Bulgarian, kept in translation files (not hard-coded in templates).
- Dates displayed as `dd.MM.yyyy`, times 24-hour, time zone `Europe/Sofia`.
- Text search must handle Cyrillic case-insensitively (see implementation guide, section 6).
- Patient numbers are internal sequential integers, displayed as `№` + number.

## 8. Open decisions (ask the human, do not assume)

1. Whether to store the Bulgarian personal ID (ЕГН). Default: do not store it. If needed, it must be an encrypted column, never logged, never shown in lists.
2. Whether original image files are additionally encrypted at the application level (recommended) or rely only on disk encryption.
3. Backup destination provider (any EU region) and retention period for backups.
4. Data retention period for dossiers, and the erasure workflow wording.

Resolved: the desktop shell is Electron, and the app must run on both Windows and macOS. Per-OS differences to handle: installers and code signing (macOS also needs notarization with an Apple Developer account), keychain behaviour through `safeStorage`, file permissions, and backup scheduling. Test on both systems.

## 9. How AI agents should use these documents

- Work one phase and one task at a time, in the order of the implementation guide.
- Do not add features, dependencies, or screens that are not described. Propose them in a note instead.
- When a requirement is ambiguous or touches an open decision, stop and ask.
- Never create fixtures from real data. Use the synthetic data generator (Phase 0 task).
- Update these documents in the same change when a decision changes.
