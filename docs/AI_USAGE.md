# AI usage record

The brief asks for a record of how generative AI was used (provenance). Each entry records the
date, the tool, the prompt, what it produced and what the team did with the output.

## Entry 1 — Research and planning

| | |
| --- | --- |
| Date | 6 to 8 November 2026 |
| Tool | Claude (Anthropic), Claude Opus 5.5 |
| Used by | Chinedu Nkem |
| Version affected | None (planning only) |

**Prompt (summarised).** Explain the project brief; suggest application ideas and whether MongoDB
is allowed; research similar student systems and real incidents; help draft the input-validation
and error-handling/logging stories.

**Output.** A research document covering the MongoDB question, similar systems, real incidents, a
feature/role table, a threat-model sketch, draft SEC-05/SEC-06 stories and a suggested stack.

**What the team did with it.** Used to choose the concept (student portal), the stack
(Node.js, Express, MongoDB) and the roles (student, lecturer, admin).

## Entry 2 — v0 baseline application

| | |
| --- | --- |
| Date | 12 November 2026 |
| Tool | Claude (Anthropic) |
| Used by | Chinedu Nkem |
| Version affected | v0 |

**Prompt (summarised).** Build a basic, working student portal (no elaborate design) that follows
the brief.

**Output.** The complete v0 application: Express server, Mongoose models, routes, EJS views,
stylesheet, demo data, Docker files, smoke test, README and the `docs/` files.

**What the team did with it.** Chinedu ran it locally with Docker, checked each role's pages,
inspected the database, and reviewed the code. The code was pushed to `v0` unchanged (commit
`3303826`).

## Entry 3 — v1, SEC-05 and SEC-06 (Chinedu's stories)

| | |
| --- | --- |
| Date | 24 November 2026 |
| Tool | Claude (Anthropic), Claude Opus 5.5 |
| Used by | Chinedu Nkem |
| Version affected | v1 |
| Stories | SEC-05 Input validation, SEC-06 Error handling and security logging |

**Prompt (summarised).** Confirm my two v1 stories and implement just my part (SEC-05 and SEC-06)
to a high standard.

**Output.** The final SEC-05/SEC-06 wording with acceptance criteria (SEC-05.1–05.6,
SEC-06.1–06.6) in `SECURITY_REQUIREMENTS.md`, plus the v1 code changes: zod schemas and a
`validate()` middleware, upload validation, search-text escaping, a pino security logger, an
admin log page, helmet headers/CSP and a central error handler.

**Security claims.** The AI claimed each criterion was implemented; the claims are listed in the
report (sections 5.5 and 5.6) and were tested independently (sections 6.5 to 6.8).

**What the team did with it.** Chinedu reviewed the code and independently tested the claims. The review found SEC-05.6 and SEC-05.1 did not hold, and these were fixed in v2 (Entries 7–8). No code was changed by hand.

## Entry 4 — v1, SEC-01 and SEC-02 (Cheryl's stories)

| | |
| --- | --- |
| Date | 24 November 2026 (commit `a57073f`) |
| Tool | Chat GPT |
| Used by | Cheryl Donga |
| Version affected | v1 |

**Prompt (summarised).** Prompt (summarised): Asked AI to implement SEC-01 authentication and SEC-02 session management, including secure password hashing, account lockout, session expiry and logout protection.

**Security claims:** Passwords are securely hashed using Argon2id, invalid login attempts are rejected, accounts lock after five failed attempts, session IDs regenerate after login, and sessions expire after 15 minutes of inactivity.

**What the team did with it: **I reviewed and manually tested the authentication and session controls using Docker, MongoDB and Chrome Developer Tools. The tests confirmed password hashing, account lockout, session regeneration and inactivity timeout.

**Output.** Argon2id hashing and account lockout (5 failed logins for 15 minutes), session-ID
regeneration, a 15-minute inactivity timeout, secure session-cookie settings, cookie cleared on
logout, and `SESSION_SECRET` made required.

**Security claims.** _To fill in by Cheryl (one per acceptance criterion)._

**What the team did with it.** _To fill in by Cheryl._

## Entry 5 — v1, SEC-03 and SEC-04 (Mireille's stories)

| | |
| --- | --- |
| Date | 26 November 2026 (commit `a5d96a0`, applied to `v1` unchanged) |
| Tool | _To fill in by Mireille_ |
| Used by | Mireille Aka |
| Version affected | v1 |

**Prompt (summarised).** _To fill in by Mireille._

**Output.** Ownership checks in `submissions.js` (lecturers grade only their modules; students
delete only their own submission) and AES encryption of phone, address and date of birth.

**Security claims.** _To fill in by Mireille (one per acceptance criterion)._

**What the team did with it.** _To fill in by Mireille._

## Entry 6 — Combining the three sets of stories into one v1

| | |
| --- | --- |
| Date | 26 November 2026 |
| Tool | Claude (Anthropic), Claude Opus 5.5 |
| Used by | Chinedu Nkem |
| Version affected | v1 |

**Prompt (summarised).** Merge the group's three sets of changes into one v1 branch.

**What the AI did.** Started from `v1` (v0 + Cheryl's commit), applied Mireille's three source
files unchanged, then added SEC-05/SEC-06 on top, keeping Cheryl's and Mireille's code as written
and adding the SEC-05/06 parts around it. Added `.env.example` and a `SETUP.md` step for the
required `SESSION_SECRET`.

**Issues observed while combining (for the owners to test).** The profile password change fails
because it still uses bcrypt while logins store Argon2id; the encryption key falls back to a
hard-coded value when `ENCRYPTION_KEY` is not set; and submission downloads still have no
ownership check. These are recorded in the report (section 7.2) and belong to SEC-01, SEC-04 and
SEC-03 respectively.

**What the team did with it.** Chinedu reviewed the combined v1; no code was changed by hand.

### Entry — v2, SEC-02 CSRF Remediation

| | |
| --- | --- |
| Date | 30 November 2026 |
| Used by | Cheryl Donga |
| Version affected | v2 |

**Change:** Replaced GET logout with POST logout and added CSRF token validation.

**Verification:** Normal logout succeeded. A POST request without a valid CSRF token returned HTTP 403 Forbidden, and the session remained active.

**Commit:** `85695e5`

**Limitation:** The recorded retests were performed before integration into the shared v2 branch.





**What the team did with it.** Chinedu decided the scope of the v2 fixes, reviewed the five
commits, and re-ran the SAST/DAST scans and his own tests; the fixes were pushed only after
those retests passed.
