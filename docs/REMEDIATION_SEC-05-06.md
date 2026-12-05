# v2 remediation: SEC-05 (input validation) and SEC-06 (error handling and logging)

Owner: Chinedu Nkem. This file covers only SEC-05 and SEC-06. Cheryl (SEC-01, SEC-02) and Mireille
(SEC-03, SEC-04) record their own remediation.

v2 starts from v1 (commit `943ea80`). Each fix below is one commit, so the change for each failed
claim can be read on its own (`git log v1..v2`). The fixes were written with AI help (see
`docs/AI_USAGE.md`, Entry 8).

## Results of the v1 verification that led to these fixes

| Requirement | v1 verdict | Found by | Problem |
| --- | --- | --- | --- |
| SEC-05.6 | Failed | Manual test T-05-06 | Rejected values reached the log through the logged URL (`/modules?q=<search text>`, `/modules/abc`) |
| SEC-05.1 | Failed | DAST (ZAP active scan), reproduced by hand | Text with a NUL character passed validation; MongoDB refused it and the user got a 500 page instead of a 400 |
| SEC-05.2 | Verified, but weakened | SAST (npm audit) | Mongoose 9.12.0 has a published `sanitizeFilter` bypass (GHSA-25v4-hrwm-qj9f), weakening the second injection layer |
| SEC-05.4 | Verified, but weakened | DAST (ZAP passive scan) | The CSP allowed styles and fonts from any `https:` site, and inline styles |
| SEC-06.3 | Verified (smaller issue) | DAST (server errors during the ZAP scan) | Two simultaneous "create user" requests with one email: the second hit the database's unique index and got a 500 |

## The fixes

### Fix 1: SEC-05.6, log the route pattern instead of the URL

- **Why the AI got it wrong.** The logger added `req.originalUrl` to every event to identify the
  request, without treating the query string and URL parameters as user input. The requirement said
  "not the rejected values", but the AI only checked the fields it wrote itself (`fields`,
  `reasons`), not the shared context it added to every line.
- **Consequence if left.** Anything a user types into a URL or search box (names, email
  addresses, fragments of attacks) is kept in the security log, which then holds personal data and
  attacker-controlled text that the admin log page displays.
- **Change.** `src/security/logger.js` logs `path` as the route pattern (`/modules/:id`). A request
  that never reached a route is logged without its query string. `src/app.js` mounts each router
  through `mount()`, which records the mount path, because Express resets `req.baseUrl` before an
  error reaches the central error handler.
- **Also changed (SEC-06.5).** Failed-login emails are masked (`s***@portal.test`). They are still
  logged, so brute-force attempts can be traced, but the log keeps less personal data.

### Fix 2: SEC-05.1, reject control characters

- **Why the AI got it wrong.** The search code escaped regular-expression characters and limited
  the length, which is what SEC-05.3 asked for, but nobody asked what characters MongoDB itself
  refuses. The AI did block control characters in uploaded `.txt` files and file names, but not in
  the shared text schemas.
- **Consequence if left.** Requests that should be rejected with 400 crash the route instead.
  It failed safe (generic page, logged with a reference), but anyone can fill the log with
  `error.unhandled` entries that hide real errors, and the validation layer does not enforce what
  SEC-05.1 claims.
- **Change.** `src/security/schemas.js`: `requiredText`, `optionalText`, the search box and the
  login email reject U+0000 to U+0008, U+000B, U+000C, U+000E to U+001F and U+007F with 400. Tabs
  and line breaks are allowed, because descriptions and feedback are multi-line. Passwords are not
  restricted, because they are never queried or shown.

### Fix 3: SEC-05.2, upgrade Mongoose

- **Why the AI got it wrong.** The AI pinned the version it had looked up when writing v1's plan.
  The fixed version came out before v1 was built, and `npm audit` was not run as part of the change.
- **Consequence if left.** SEC-05.2 has two layers: validation, then Mongoose's `sanitizeFilter`.
  With a known bypass in the second layer, any route where validation is missed or wrong would be
  open to operator injection, the attack that logged in as admin on v0 without knowing the
  admin's email.
- **Change.** `package.json` and `package-lock.json`: Mongoose 9.13.2.

### Fix 4: SEC-05.4, tighten the CSP

- **Why the AI got it wrong.** The AI kept helmet's default policy and only switched off
  `upgrade-insecure-requests`. Scripts were locked down, but the defaults for styles and fonts were
  never reviewed against what the pages actually use.
- **Consequence if left.** If an HTML injection point were ever found, an attacker could load CSS
  from any site. CSS alone can leak data (attribute selectors that request a URL per character) and
  restyle a page to trick users.
- **Change.** `src/app.js`: `styleSrc` and `fontSrc` set to `'self'`. The pages use one
  stylesheet (`/style.css`), no inline styles and no outside fonts.

### Smaller fixes

- **SEC-06.3, duplicate-key race.** `src/app.js`: a MongoDB duplicate-key error (code 11000) gives
  a 409 "Already exists" page and a `data.duplicate_rejected` log entry with the field names only,
  instead of a 500.
- **SEC-05.6, size of rejected uploads.** `src/routes/assignments.js`: when Multer rejects a file
  for size it never arrives, so v1 logged no size. The request's declared `Content-Length` is now
  logged as `requestBytes`.

## Regression tests on v2

Run against v2 (port 3000) with v1 (port 3002) and v0 (port 3001) alongside, each on a fresh
database with the demo data. Evidence IDs refer to the v2 evidence pack.

| Test | Checks | v1 | v2 | Verdict |
| --- | --- | --- | --- | --- |
| R-01 | NUL in search (`/modules?q=%00`, `/admin/users?q=abc%00def`); tab and line break still accepted; BEL in a title rejected | 500, 500 | 400, 400; normal text saved | Verified |
| R-02 | 51-character search, invalid ID `abc`: rejected values in the log | Both found | None (`/modules`, `/modules/:id`) | Verified |
| R-03 | CSP `style-src` and `font-src`; pages still styled, no CSP errors in Chrome | `'self' https: 'unsafe-inline'` | `'self'` only | Verified |
| R-04 | Installed Mongoose and `npm audit` | 9.12.0, advisory listed | 9.13.2, no Mongoose advisory | Verified |
| R-05 | Two simultaneous create-user requests with one email | 302 and 500 | 302 and 409, one user saved | Verified |
| R-06 | Failed login with an unknown email | Full email logged | `s***@portal.test` | Verified |
| T-05-01 to T-06-06 | Full SEC-05/06 suite re-run on v2 | 11 of 12 (T-05-06 failed) | 12 of 12 | Verified |
| `test/smoke.js` | Whole-app smoke test | 32 of 33 | 32 of 33 | Same failure as v1 (password change, SEC-01) |
| Semgrep | Same rules as v1 | 31 findings | 31 findings, none new | No regression |
| ZAP, logged in as admin | Same plan as v1 | 2 CSP alerts; 7 server errors during the scan | CSP alerts gone; 0 server errors; 139 NUL probes rejected with 400 | Verified |

The v2 ZAP scan also showed two alerts that v1's scan did not, because ZAP's beta rules only loaded
for the v2 scan: "Source Code Disclosure - File Inclusion" (a false positive, reproduced by hand on
both v1 and v2: the responses differ because of validation, and none contains source code) and
"Cookie Slack Detector" (informational: removing the session cookie ends the session, as expected).

T-06-06 needed one change for v2: it used to plant its HTML payload in the log through a failed
login email, which v2 now masks. The payload is now written into the log file directly, so the log
page's escaping is still tested.

## Not fixed (accepted or owned by someone else)

| Item | Decision | Reason |
| --- | --- | --- |
| Uploads: a file that only starts with `%PDF-`, or a ZIP renamed `.docx`, is accepted | Accepted residual risk | Files are only ever downloaded (`Content-Disposition: attachment`, `nosniff`), never shown in the browser; full format parsing is out of scope |
| Update forms ignore unknown fields (ZAP's `studentNumber[$gt]`, D-05) | Accepted | No operator reaches MongoDB; strict schemas would break forms the moment a CSRF token field is added |
| No CSRF tokens | Not in SEC-05/06 | Session security (SEC-02, Cheryl); `SameSite=Lax` reduces the risk |
| `cross-spawn` advisory in `npm audit` | Not in SEC-05/06 | Comes in through `argon2` (SEC-01, Cheryl); triaged as not exploitable in the v1 SAST review (S-05) |
| Password change fails (`test/smoke.js`) | Not in SEC-05/06 | Profile page still uses bcrypt while logins use Argon2id (SEC-01, Cheryl) |
