# CA3-Project: Student Portal

A student portal web application built for the DFCS H4013 Application Security CA3 project.
Students view their modules, announcements and grades and upload assignment work. Lecturers post
announcements, set assignments and grade submissions. Admins manage users and modules.

All data in the application is synthetic demo data.

## Versions

The project follows a Secure Software Development Life Cycle with three versions, each kept on its
own branch:

| Branch | Version | State |
| --- | --- | --- |
| `v0` | AI-developed baseline | Working application **before** dedicated security hardening |
| `v1` | AI-secured | After prompting AI to implement the documented security requirements |
| `v2` | Verified / remediated | After testing, justified remediation and regression testing |

This is the **v1** branch: v0 plus all six security stories, each added by its owner with AI. See
[docs/SECURITY_REQUIREMENTS.md](docs/SECURITY_REQUIREMENTS.md) for the stories and
[docs/AI_USAGE.md](docs/AI_USAGE.md) for the record of how AI was used. v1 has not been
independently verified yet, so it must still only be run locally.

| Story | Owner | In v1 |
| --- | --- | --- |
| SEC-01 Authentication | Cheryl Donga | Added |
| SEC-02 Session management | Cheryl Donga | Added |
| SEC-03 Authorisation | Mireille Aka | Added |
| SEC-04 Data protection | Mireille Aka | Added |
| SEC-05 Input validation | Chinedu Nkem | Added |
| SEC-06 Error handling and logging | Chinedu Nkem | Added |

Admins can see recent security events at http://localhost:3000/admin/logs. The full log is in
`logs/security.log` inside the app container (`docker compose exec app cat logs/security.log`).

## Features

| Area | Student | Lecturer | Admin |
| --- | --- | --- | --- |
| User accounts | View and update own profile, change password | Same | Create, view, update, delete users; assign roles |
| Modules | View enrolled modules | View modules they teach | Create, view, update, delete modules; enrol students |
| Announcements | Read | Create, update, delete | Create, update, delete |
| Assignments | Read | Create, update, delete | Create, update, delete |
| Submissions | Upload, download, replace, delete own file | Download and grade | Download and grade |
| Grades | View own grades and feedback | Give grades and feedback | Give grades and feedback |

## Technology

- Node.js with Express 5 (server) and EJS (server-rendered pages)
- MongoDB with Mongoose (database)
- express-session with connect-mongo (login sessions stored in MongoDB)
- Multer (file uploads), argon2 and bcryptjs (password hashing)
- helmet (security headers), zod (input validation), pino (security logging)
- Docker Compose (runs the app and the database together)

## Running the application

New to the project? Follow the step-by-step [SETUP.md](SETUP.md) instead.

### Option 1: Docker (recommended)

```
copy .env.example .env
docker compose up --build
```

Edit `.env` and set your own `SESSION_SECRET` first (on Mac use `cp` instead of `copy`).
Then open http://localhost:3000. The first start fills the database with demo data.

To stop: `docker compose down` (add `-v` to also delete the database and uploaded files).

### Option 2: Node.js and a local MongoDB

You need Node.js 22 or newer and MongoDB running on `localhost:27017`.

```
npm install
npm start
```

Settings can be changed with environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port the web server listens on |
| `MONGO_URL` | `mongodb://localhost:27017/student_portal` | Database connection string |
| `SESSION_SECRET` | none (required) | Secret used to sign the session cookie; set it in `.env` (see `.env.example`) |
| `ENCRYPTION_KEY` | built-in value | 32-character key used to encrypt personal details (SEC-04) |
| `SESSION_COOKIE_SECURE` | `false` | Set to `true` to send the session cookie over HTTPS only |

### Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@portal.test | Admin123! |
| Lecturer | j.murphy@portal.test | Lecturer123! |
| Lecturer | a.kelly@portal.test | Lecturer123! |
| Student | s.byrne@portal.test | Student123! |
| Student | t.walsh@portal.test | Student123! |
| Student | n.doyle@portal.test | Student123! |
| Student | d.okafor@portal.test | Student123! |

`npm run seed` wipes the database and loads the demo data again.

### Functional tests

With the app running and the demo data loaded:

```
npm test
```

This runs `test/smoke.js`, which logs in as each role and checks that the main create, read,
update and delete flows work. It is also used for regression testing between versions.

## Project structure

```
src/
  app.js            Express setup, sessions, route registration, start-up
  seed.js           Demo data
  middleware/       Login and role checks
  security/         Validation schemas, upload checks, security logger (SEC-05, SEC-06)
  utils/            Field encryption (SEC-04)
  models/           Mongoose models: User, Module, Announcement, Assignment, Submission
  routes/           One file per area: auth, dashboard, profile, modules, announcements,
                    assignments, submissions, grades, admin
  views/            EJS page templates
  public/           Stylesheet
uploads/            Uploaded assignment files (not committed)
test/smoke.js       Functional smoke test
logs/               Security log (not committed)
docs/               Security requirements, AI usage record and v0 baseline notes
```

## Third-party software and licences

| Component | Version | Licence | Source |
| --- | --- | --- | --- |
| Node.js | 24 (Docker image `node:24-alpine`) | MIT | https://nodejs.org |
| MongoDB Community Server | 8 (Docker image `mongo:8`) | SSPL v1 | https://www.mongodb.com |
| express | 5.3.0 | MIT | https://www.npmjs.com/package/express |
| mongoose | 9.12.0 | MIT | https://www.npmjs.com/package/mongoose |
| ejs | 7.0.2 | Apache-2.0 | https://www.npmjs.com/package/ejs |
| express-session | 1.19.0 | MIT | https://www.npmjs.com/package/express-session |
| connect-mongo | 6.0.0 | MIT | https://www.npmjs.com/package/connect-mongo |
| bcryptjs | 3.0.3 | BSD-3-Clause | https://www.npmjs.com/package/bcryptjs |
| multer | 2.5.0 | MIT | https://www.npmjs.com/package/multer |
| argon2 | 0.45.2 | MIT | https://www.npmjs.com/package/argon2 |
| helmet | 8.3.0 | MIT | https://www.npmjs.com/package/helmet |
| zod | 4.6.7 | MIT | https://www.npmjs.com/package/zod |
| pino | 10.4.0 | MIT | https://www.npmjs.com/package/pino |

The application code was generated with AI assistance for this project (see
[docs/AI_USAGE.md](docs/AI_USAGE.md)). No code was reused from other projects.
