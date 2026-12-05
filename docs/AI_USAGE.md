# AI usage record

The brief asks for a record of how generative AI was used (provenance). Add a new entry every time
AI is used for the project: the date, the tool, the prompt, what it produced and what the team did
with the output.

## Entry 1: Research and planning

| | |
| --- | --- |
| Date | 6 to 8 November 2026 |
| Tool | Claude (Anthropic), model Claude Opus 5.5, in the Claude app |
| Used by | Chinedu Nkem |
| Version affected | None (planning only) |

**Prompts (summarised).** Explain the project brief; suggest application ideas; say whether MongoDB
is allowed; research similar student systems and real incidents; brainstorm for the input
validation, error handling and logging stories.

**Output.** A research document covering the MongoDB question, similar systems, real incidents,
a proposed feature and role table, a threat model sketch, draft SEC-05 and SEC-06 stories and a
suggested tech stack.

**What the team did with it.** Used as background for choosing the concept (student portal),
the stack (Node.js, Express, MongoDB) and the roles (student, lecturer, admin).

## Entry 2: v0 baseline application

| | |
| --- | --- |
| Date | 12 November 2026 |
| Tool | Claude (Anthropic), model Claude Fable 5.2, in the Claude app |
| Used by | Chinedu Nkem |
| Version affected | v0 |

**Prompt (verbatim).**

> ALRIGHT CAN U START WORKING ON THE WEBSITE , IT DOES NOT NEED TO BE CRAZY LOOKING FOR A STUDENT
> PORTAL it just needs to function and for now lets get the websitte working ,and make sure it
> follows the guideline for the reportt

**Context the AI already had.** The project brief, the group's draft report, and the research
document from Entry 1 (feature and role table, tech stack).

**Output.** The whole v0 application: Express server, Mongoose models, routes, EJS pages,
stylesheet, demo data, Dockerfile and Docker Compose file, functional smoke test, README and the
two files in `docs/`.

**How the AI interpreted "follows the guideline".** The brief defines v0 as a "functional
AI-generated application before dedicated security hardening". The AI therefore built the
features and the basic behaviour any login-based app needs (password hashing with bcrypt, a login
check, role checks on pages), and left the controls in the group's six security stories for v1.
The full list is in [V0_BASELINE.md](V0_BASELINE.md).

**Checks done by the AI.** Ran the application against MongoDB 8.0 and ran `test/smoke.js`
(33 functional checks, all passed). Looked at the main pages for each role in a browser.
The Docker Compose set-up was written but not run by the AI.

**What the team did with it.** Chinedu Nkem ran the application locally with Docker Compose on
12 November 2026, logged in as the student, lecturer and admin demo accounts to check each role's
pages, and inspected the `student_portal` database in MongoDB Compass. No changes were made to the
AI-generated code by hand. The code was pushed to the `v0` branch on 12 November 2026 (commit
`3303826`). This AI usage file was left out of that commit by mistake and was added on the `v1`
branch. _To add: who read through the code and when._

The v0 screenshots (`v0-screenshots.zip`) were taken by the AI on 12 November 2026 from commit
`3303826`, running with the demo data in the AI's own test environment, not on a team member's
computer.

## Entry 3: v1, SEC-05 and SEC-06 (Chinedu's stories)

| | |
| --- | --- |
| Date | 24 November 2026 |
| Tool | Claude (Anthropic), model Claude Opus 5.5, in the Claude app |
| Used by | Chinedu Nkem |
| Version affected | v1 |
| Stories | SEC-05 Input validation, SEC-06 Error handling and security logging |

**Prompts (verbatim).**

> so what are my ai stories for v1

> okay can you start doing just my part and make sure the story is very good]

**Context the AI already had.** The project brief, the v0 code, and the draft SEC-05 and SEC-06
stories from the research document.

**Output.**

1. The final wording of SEC-05 and SEC-06, with numbered acceptance criteria (SEC-05.1 to
   SEC-05.6, SEC-06.1 to SEC-06.6), in [SECURITY_REQUIREMENTS.md](SECURITY_REQUIREMENTS.md).
2. Code changes on the `v1` branch:

| File | Change |
| --- | --- |
| `src/security/schemas.js` (new) | zod validation schemas for every route that takes input |
| `src/security/validate.js` (new) | Middleware that applies the schemas, returns 400 and logs failures |
| `src/security/upload.js` (new) | Upload limits, extension allowlist, signature-byte check, random file names |
| `src/security/text.js` (new) | Escapes search text before it is used as a regular expression |
| `src/security/logger.js` (new) | pino JSON security logger writing to `logs/security.log`, with redaction |
| `src/security/logReader.js` (new), `src/views/admin/logs.ejs` (new) | Admin-only security log page |
| `src/public/js/confirm.js` (new) | Replaces inline `onsubmit` handlers so the CSP can block inline scripts |
| `src/app.js` | Production mode, `sanitizeFilter`, helmet headers and CSP, body-size limits, non-extended form parsing, request IDs, central error handler |
| `src/routes/*.js` | Validation on every route; 404 instead of crashes for missing records; safer deletion order; security events logged |
| `src/middleware/auth.js` | Logs access denied (403) |
| `src/views/*` | `data-confirm` attributes, error page shows details and reference ID, upload hints |
| `Dockerfile`, `docker-compose.yml` | `NODE_ENV=production`; volume for `logs` |
| `package.json` | Added helmet 8.3.0, zod 4.6.7, pino 10.4.0 (all MIT) |

**Security claims made by the AI.** These are the AI's claims, not verified results. Each one
must be tested independently and given a verdict in the verification matrix.

| Criterion | Claim |
| --- | --- |
| SEC-05.1 | Every route that accepts input (params, query string or body) runs through a zod schema in `validate()` before the handler. Invalid input gets HTTP 400 and the handler never runs, so nothing is saved. The grade is also checked against the assignment's maximum marks. |
| SEC-05.2 | Form bodies are parsed with `extended: false`, so form fields can only be strings. Every schema field is a string type, so JSON objects such as `{"$ne": null}` are rejected with 400. URL IDs must match `^[a-f0-9]{24}$`. `mongoose.set('sanitizeFilter', true)` is enabled globally; the app's own `$in`/`$ne` filters are wrapped in `mongoose.trusted()`. |
| SEC-05.3 | Search text is limited to 50 characters and passed through `escapeRegex()`, so characters such as `.*` are matched literally. |
| SEC-05.4 | EJS escapes all output with `<%= %>` (the only `<%-` uses are template includes). helmet sends a Content-Security-Policy with `script-src 'self'` and `script-src-attr 'none'`; the inline `onsubmit` handlers were moved to `/js/confirm.js`. |
| SEC-05.5 | Uploads are limited to one file of 5 MB, held in memory, and must have a `.pdf`, `.docx`, `.txt` or `.zip` extension AND matching signature bytes (`%PDF-`, `PK\x03\x04`, or valid UTF-8 text without binary control characters). Accepted files are saved as `<random UUID>.<ext>` in `uploads/`, which is not served by `express.static`; downloads use `res.download`, which sends `Content-Disposition: attachment`. The stored path is checked to be inside `uploads/`. |
| SEC-05.6 | Every validation failure is logged as `input.validation_failed` with field names and reasons but not values; every rejected upload is logged as `upload.rejected` with the reason and size. |
| SEC-06.1 | A single error-handling middleware at the end of `app.js` handles every unhandled error: the user sees a generic page with an 8-character reference, and the full error and stack are logged as `error.unhandled` with the same reference. Unknown routes render a 404 page. |
| SEC-06.2 | `NODE_ENV` defaults to `production` in `app.js` and is set in the Dockerfile and Compose file. helmet removes `X-Powered-By`. Malformed JSON and oversized bodies return a generic 400/413 page. |
| SEC-06.3 | Routes that load a record by ID return 404 if it does not exist. Deleting an assignment, module or user removes submissions, files, assignments and announcements first and the parent record last. Uploads are written to disk only after all checks pass; if the database update then fails, the new file is deleted. A duplicate email on user update is checked instead of causing a database error. |
| SEC-06.4 | Events are written by pino as one JSON object per line to `logs/security.log`, each with `time`, `event`, `outcome`, `userId`, `role`, `ip`, `method`, `path` and `requestId`. Logged events: `auth.login.success`, `auth.login.failure`, `auth.logout`, `access.denied`, `input.validation_failed`, `upload.rejected`, `error.unhandled`, `admin.user.created/updated/deleted` (with `roleChange`), `admin.module.created/updated/deleted`, `assignment.created/updated/deleted`, `grade.changed` (with `oldGrade` and `newGrade`), plus announcement, submission and profile events. |
| SEC-06.5 | Passwords, session IDs and request bodies are never passed to the logger, and pino's `redact` option censors password and cookie fields as a second layer. User text in log entries (attempted email, path) is cut to 100/200 characters, and JSON encoding turns line breaks into `\n`, so input cannot start a new log line. |
| SEC-06.6 | `/admin/logs` is behind `requireRole('admin')` (non-admins get 403 and an `access.denied` event) and renders every value with `<%= %>`. |

**Known limitations the AI pointed out.**

- The DOCX check only confirms the file is a ZIP archive (DOCX files are ZIP archives), so a ZIP
  renamed to `.docx` would pass. Uploaded files are not scanned for malware.
- The CSP still allows inline styles (`style-src 'unsafe-inline'`), which is helmet's default.
- MongoDB in this Docker set-up is a single server, so multi-step deletions are ordered but not
  transactional: a crash between steps can still leave the operation half done (but without
  dangling references).
- Logs are a plain file in a Docker volume with no rotation, tamper protection or alerting.
- The failed-login event records the attempted email (cut to 100 characters) so brute-force
  attempts can be traced; that is personal data in the log.
- Passwords are only length-checked here; strength rules belong to SEC-01.

**Checks done by the AI.** Ran v1 against MongoDB 8.0 and re-ran `test/smoke.js` (33 functional
checks, all passed). Made a few quick requests to confirm the new code is wired up (an operator
login returns 400, a fake PDF is refused, the error page hides details when the database is
stopped). These are development checks only; they are not the independent verification the
brief requires.

**What the team did with it.** _To fill in: who reviewed the code and what was changed by hand,
if anything._

## Entry 4: v1, SEC-01 and SEC-02 (Cheryl's stories)

| | |
| --- | --- |
| Date | 24 November 2026 (commit `a57073f`) |
| Tool | _To fill in by Cheryl_ |
| Used by | Cheryl Donga |
| Version affected | v1 |

**Prompt (verbatim).** _To fill in by Cheryl._

**Output.** Argon2id hashing in `src/routes/auth.js` and `src/seed.js` (bcrypt hashes upgraded at
next login); account lockout after 5 failed logins for 15 minutes (`failedLoginAttempts`,
`lockUntil` in `src/models/User.js`); session ID regenerated at login; 15-minute inactivity
timeout and session cookie settings in `src/app.js`; cookie cleared on logout; `SESSION_SECRET`
now required.

**Security claims made by the AI.** _To fill in by Cheryl (one per acceptance criterion)._

**What the team did with it.** _To fill in by Cheryl._

## Entry 5: v1, SEC-03 and SEC-04 (Mireille's stories)

| | |
| --- | --- |
| Date | 26 November 2026 (commit `a5d96a0` on the `v2` branch; applied to `v1` unchanged) |
| Tool | _To fill in by Mireille_ |
| Used by | Mireille Aka |
| Version affected | v1 |

**Prompt (verbatim).** _To fill in by Mireille._

**Output.** Ownership checks in `src/routes/submissions.js` (a lecturer can only grade submissions
in modules they teach; a student can only delete their own submission); AES encryption of phone,
address and date of birth on the profile page (`src/utils/encryption.js`,
`src/routes/profile.js`).

**Security claims made by the AI.** _To fill in by Mireille (one per acceptance criterion)._

**What the team did with it.** _To fill in by Mireille._

## Entry 6: Combining the three sets of stories into one v1

| | |
| --- | --- |
| Date | 26 November 2026 |
| Tool | Claude (Anthropic), model Claude Opus 5.5, in the Claude app |
| Used by | Chinedu Nkem |
| Version affected | v1 |

**Prompt (verbatim).**

> my group members uploaded their own so u can start building the main one

**What the AI did.**

1. Started from the `v1` branch (v0 + Cheryl's commit `a57073f`).
2. Applied Mireille's three source files from her commit `a5d96a0` unchanged, as a commit in her
   name. Her commit was on a `v2` branch that did not start from v0. Not brought across: the README
   reset to one line, `src/routes/submissions_backup.js` (an unused copy of the v0 file) and
   `package-lock.json` formatting changes.
3. Added SEC-05 and SEC-06 (Entry 3) on top. Where the same files were changed by more than one
   person (`src/app.js`, `src/routes/auth.js`, `src/routes/profile.js`,
   `src/routes/submissions.js`, `docker-compose.yml`, `package.json`), Cheryl's and Mireille's code
   was kept as they wrote it, and the SEC-05/06 parts were added around it: input validation before
   their handlers, security-log calls in their login, logout, timeout and 403 branches, and 404
   checks before their code reads a record.
4. Added `.env.example` and a step in `SETUP.md`, because Cheryl's change makes `SESSION_SECRET`
   required and Docker Compose will not start without it.

**What the AI deliberately did not change.** Cheryl's and Mireille's controls were not fixed or
improved, so that their independent verification tests the code their own prompts produced.

**Observed while combining (for the owners to test and confirm).**

- With Cheryl's change, changing your own password on the profile page always fails ("Current
  password is incorrect"), because `src/routes/profile.js` still checks and creates bcrypt hashes
  while logins now store Argon2id. The same failure happens on Cheryl's `v1` commit on its own, so
  it is not caused by the merge. New users created by an admin also still get bcrypt hashes
  (`src/routes/admin.js`). `test/smoke.js` reports this as 1 failed check out of 33.
- The seed data gives every account with the same demo password the same Argon2id hash, because
  `src/seed.js` hashes each password once and reuses it. This is the demo data, not a missing salt.
- Mireille's encryption is only applied when a user saves their own profile. Seeded users and users
  created or edited by an admin are stored in plain text, and the admin user list shows the
  encrypted text for users who have saved their profile. Because SEC-05 checks the phone format,
  an admin can no longer save such a user without retyping the phone number.
- The encryption key falls back to a fixed value written in `src/utils/encryption.js` when
  `ENCRYPTION_KEY` is not set, which is the case in Docker Compose.
- Submission downloads, module pages, announcement and assignment changes, and submitting to an
  assignment still have no ownership check (only grading and deleting a submission were changed).

**Checks done by the AI.** Ran the combined v1 against MongoDB 8.0: `test/smoke.js` gave 32 of 33
checks passed (the password change above). In a browser: each role can log in, a profile update is
stored encrypted and shown decrypted, a lecturer can grade their own module, and a sixth wrong
password locks the account. These are development checks, not the independent verification.

**What the team did with it.** _To fill in._

## Entry 7: AI cross-check of SEC-05 and SEC-06 (testing only)

| | |
| --- | --- |
| Date | 4 December 2026 |
| Tool | Claude (Anthropic), model Claude Opus 5.5, in the Claude app |
| Used by | Chinedu Nkem |
| Version affected | v1 (tested only, no code changed) |

**Prompt (verbatim).**

> can u do the next step , i wanna compare mine and ur test ,

**What the AI did.** Ran tests T-05-01 to T-06-06 against a local copy of v1 (commit `943ea80`),
with v0 alongside, using Python scripts and Playwright with Chrome. Ran SAST (Semgrep, njsscan,
ESLint security plugin, npm audit) and DAST (OWASP ZAP, three scans), triaged every finding and
saved evidence files EV-\*, S-\* and D-\*. Result: 10 of 12 SEC-05/06 criteria verified,
SEC-05.6 failed (manual test) and SEC-05.1 failed (found by ZAP).

**What the team did with it.** _To fill in: where Chinedu's own tests agreed or differed, and
which results in the report are his own._

**Note.** The same AI wrote SEC-05 and SEC-06 (Entry 3), so this is a cross-check, not the
independent verification the brief asks for.

## Entry 8: v2 remediation of SEC-05 and SEC-06

| | |
| --- | --- |
| Date | 5 December 2026 |
| Tool | Claude (Anthropic), model Claude Opus 5.5, in the Claude app |
| Used by | Chinedu Nkem |
| Version affected | v2 |

**Prompt (verbatim).**

> finish the rest of the assingment

Asked which fixes to code, Chinedu chose "Mine only": the SEC-05/06 fixes, with Cheryl and
Mireille fixing their own stories.

**Output.** Five commits on top of v1, one per fix (details in `docs/REMEDIATION_SEC-05-06.md`):

1. SEC-05.6: the log records the route pattern (`/modules/:id`), not the URL typed; failed-login
   emails are masked (SEC-06.5).
2. SEC-05.1: control characters (such as NUL) are rejected with 400 in free text, search and the
   login email.
3. SEC-05.2: Mongoose upgraded from 9.12.0 to 9.13.2 (advisory GHSA-25v4-hrwm-qj9f).
4. SEC-05.4: the CSP allows styles and fonts from the portal only.
5. SEC-06.3 and SEC-05.6: a duplicate-key race gives 409 instead of 500; rejected uploads log
   their declared size.

**Security claim made by the AI (v2).** Each failed or weakened claim from the verification is
fixed, and nothing else changed behaviour. The AI's own regression run on v2: 12 of 12 T-05/T-06
tests and 6 of 6 before/after tests (R-01 to R-06) passed; Semgrep reported the same 31 findings
as v1 and nothing new; a ZAP scan logged in as admin no longer reported the CSP alerts and caused
no server errors (v1: 7); `test/smoke.js` gave 32 of 33 (the same password-change failure as v1,
which belongs to SEC-01).

**What the team did with it.** _To fill in: Chinedu's review of the five commits and his own
regression tests on v2._

## Entry template

| | |
| --- | --- |
| Date | |
| Tool | |
| Used by | |
| Version affected | v0 / v1 / v2 |

**Prompt (verbatim).**

**Output.**

**Security claim made by the AI (v1 and v2 only).**

**What the team did with it.**
