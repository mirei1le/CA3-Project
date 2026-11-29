# Security requirements

Security user stories for the student portal. Each member owns two stories through the whole
S-SDLC: requirement, AI-assisted implementation (v1), independent verification, remediation (v2).

| ID | Area | Owner |
| --- | --- | --- |
| SEC-01 | Authentication | Cheryl Donga |
| SEC-02 | Session management | Cheryl Donga |
| SEC-03 | Authorisation | Mireille Aka |
| SEC-04 | Data protection | Mireille Aka |
| SEC-05 | Input validation | Chinedu Nkem |
| SEC-06 | Error handling and security logging | Chinedu Nkem |

SEC-01 to SEC-04 are in the group report document. Each acceptance criterion below has its own ID
(for example SEC-05.2) so it can be mapped to a verification test in the verification matrix.

---

## SEC-05: Input validation

**Owner:** Chinedu Nkem  
**OWASP Top 10:2025:** A05 Injection; also A06 Insecure Design (file upload)  
**OWASP ASVS 5.0:** V1 Encoding and Sanitization, V2 Validation and Business Logic, V5 File Handling

### Security user story

As a student, I want everything that anyone submits to the portal to be checked on the server
before it reaches the database or another user's screen, so that nobody can use a form, a link or
an uploaded file to read or change records they shouldn't, or to run code in my browser.

### Security risk

The portal stores student records in MongoDB and shows user-written text (announcements, comments,
feedback) to other users. Without server-side validation:

- **NoSQL injection.** A request can send a MongoDB query operator instead of a value, for example
  a login with `email[$ne]=x` or the JSON body `{"email": {"$ne": null}}`. The value is then
  treated as part of the query, which can match records the user never named. This is how the
  Rocket.Chat NoSQL injection (CVE-2021-22911) leaked password-reset tokens.
- **Regular-expression injection.** Search text used directly as a regular expression can match
  everything or be made deliberately slow.
- **Stored cross-site scripting (XSS).** Script in an announcement or comment could run in every
  reader's browser and act as them.
- **Dangerous uploads.** An attacker could upload an HTML page or script renamed to `.pdf`, an
  oversized file to fill the disk, or a file name containing `../` to write outside the upload
  folder.

### Acceptance criteria

| ID | Criterion |
| --- | --- |
| SEC-05.1 | Every route that accepts input validates it on the server against a schema (type, length, format and allowed values) before it is used. Invalid requests are rejected with HTTP 400 and nothing is saved. Checks in the browser are not relied on. |
| SEC-05.2 | Only plain values (strings, numbers, record IDs) reach database queries. Request values that are objects, or that contain keys starting with `$`, are rejected. As a second layer, Mongoose query filter sanitisation (`sanitizeFilter`) is enabled for the whole application. Record IDs in URLs must be valid 24-character MongoDB ObjectIds. |
| SEC-05.3 | Search text is length-limited and every regular-expression special character is escaped, so it is matched literally. |
| SEC-05.4 | All user-supplied content is HTML-escaped when shown, and a Content Security Policy only allows scripts loaded from the portal itself (no inline scripts or event handlers). |
| SEC-05.5 | Assignment uploads accept only PDF, DOCX, TXT and ZIP files of at most 5 MB, one file per request. The file type is checked from the file's content (its signature bytes), not only its extension or the browser's `Content-Type`. The stored file gets a random server-generated name and is kept outside the public web folder; it is only returned as a download (`Content-Disposition: attachment`). |
| SEC-05.6 | Every rejected input or upload is recorded in the security log as a validation failure, with the route and the fields that failed, but not the rejected values themselves (see SEC-06). |

---

## SEC-06: Error handling and security logging

**Owner:** Chinedu Nkem  
**OWASP Top 10:2025:** A10 Mishandling of Exceptional Conditions; A09 Security Logging and
Alerting Failures  
**OWASP ASVS 5.0:** V16 Security Logging and Error Handling

### Security user story

As a portal administrator, I want the portal to fail safely and to keep a reliable record of
security-relevant events, so that errors never reveal how the system is built, and so that
suspicious activity such as repeated failed logins or attempts to reach admin pages can be noticed
and investigated afterwards.

### Security risk

- **Information disclosure.** Express's built-in error handler sends the full stack trace to the
  browser whenever `NODE_ENV` is not `production`. In v0, an invalid record ID in a URL is enough
  to trigger this. The trace reveals file paths, library names and database details that help an
  attacker plan the next step.
- **Crashes and half-finished changes.** Unhandled errors (for example, editing a record that no
  longer exists) can crash a request part-way, and a multi-step deletion that fails part-way can
  leave records pointing to data that no longer exists.
- **No audit trail.** v0 logs nothing. In the PowerSchool breach (December 2024), the logs did not
  go back far enough to show what an attacker had done months earlier. Without logs, brute-force
  logins, privilege abuse and grade tampering cannot be detected or traced.
- **Unsafe logs.** Logs that contain passwords or session IDs become a target themselves, and logs
  written as plain text lines can be forged by input containing line breaks (log injection,
  CWE-117).

### Acceptance criteria

| ID | Criterion |
| --- | --- |
| SEC-06.1 | One central error handler deals with every unhandled error. The user sees a generic message and a short reference ID; the full error and stack trace are written only to the server's security log under that same reference ID. Unknown pages return a generic 404 page. |
| SEC-06.2 | The application runs with `NODE_ENV=production` and never sends stack traces, database error messages, file paths or framework version headers (such as `X-Powered-By`) to the browser, including for malformed requests. |
| SEC-06.3 | Operations fail closed: a request for a record that does not exist returns a 404 page instead of crashing; multi-step deletions remove dependent records before the parent record, so a failure part-way never leaves orphaned references; and a failed or rejected upload leaves no file behind. |
| SEC-06.4 | Security events are written as structured JSON (one event per line) to `logs/security.log`, each with a timestamp, event name, outcome, user ID and role (when logged in), source IP address, HTTP method, path and request ID. Logged events include at least: login success and failure, logout, access denied, validation failure, rejected upload, unhandled error, admin user create/update/delete (including role changes), module create/update/delete, assignment deletion, and grade changes (old and new grade). |
| SEC-06.5 | Logs never contain passwords, session IDs, cookies or full personal records. User-supplied text in log entries is length-limited and JSON-encoded, so line breaks in input cannot create fake log entries. |
| SEC-06.6 | Admins can view the most recent security events on an admin-only page. Other roles are refused (and the refusal is logged), and every logged value is HTML-escaped on that page. |
