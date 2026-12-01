# INKORA API

Express + Mongoose (MongoDB) backend for the INKORA examination system.
The React frontend calls this API through `src/api/examApi.js`.

## 1. Set up

Requirements: Node.js 20 or newer, MongoDB 6 or newer (local or Atlas).

    npm install
    cp .env.example .env        # then set JWT_SECRET and the default passwords
    npm run seed                # creates the demo accounts (safe to run again)
    npm run dev                 # starts on http://localhost:5000

Check that it is running: `GET http://localhost:5000/api/health` should return `{"ok":true}`.

Demo accounts (after seeding): `admin@inkora.test`, `examiner@inkora.test`, and students by email
or roll number (`58063`, `60112`, `60245`, `60301`). Passwords are the defaults in `.env`.

## 2. Tests

    npm test          # unit tests: business rules, section parsing, security gate (no database needed)
    npm run test:db   # 23 end-to-end API tests against a real MongoDB

By default the database tests use `mongodb://127.0.0.1:27017/inkora_test`. The database is erased first,
so never point `TEST_MONGO_URI` at real data. To run them with transactions, use a replica set and set
`USE_TRANSACTIONS=true` with `TEST_MONGO_URI=mongodb://host:port/db?replicaSet=rs0`.

## 3. Layout

    src/
      app.js            Express setup, security headers, rate limits, error handling
      server.js         starts the server and closes cleanly on shutdown
      config.js         reads environment variables
      db.js             MongoDB connection
      models/           User, Section, Enrollment, Exam, Submission, AuditLog
      routes/           /auth, /student, /examiner, /admin
      controllers/      the work of each route
      services/         audit log, passwords, section import, ownership checks, transactions
      lib/              pure rules (validation, marks, deadline), response shapes (presenters)
    scripts/seed.js     demo accounts
    tests/unit/         runs without a database
    tests/db/           runs against an in-memory MongoDB

## 4. Endpoints

All routes are under `/api`. Every route except `/auth/login` needs `Authorization: Bearer <token>`.
Errors are `{ "error": "message" }`.

| Method | Path | Who | What |
|---|---|---|---|
| POST | /auth/login | anyone | Sign in with email or roll number. Returns `{ user, token }` |
| POST | /auth/logout | signed in | Records the sign-out |
| GET | /student/exams | student | Published exams assigned to them, with their status |
| GET | /student/exams/:examId | student | One exam (no answer key) and their attempt |
| POST | /student/exams/:examId/start | student | Starts the attempt, or resumes it |
| PUT | /student/submissions/:subId/answers/:questionId | student | Autosave handwriting |
| PUT | /student/submissions/:subId/choices/:questionId | student | Choose an MCQ option |
| POST | /student/submissions/:subId/questions/:questionId/toggle | student | Mark a question answered |
| POST | /student/submissions/:subId/submit | student | Submit the script |
| GET | /student/submissions/:subId/receipt | student | Submission receipt |
| GET | /student/submissions/:subId/result | student | Result, after marking |
| GET | /examiner/exams | examiner | Exams they created |
| POST | /examiner/exams | examiner | Create a draft |
| GET / PUT | /examiner/exams/:examId | examiner | Read or edit a draft (published exams are locked) |
| POST | /examiner/exams/:examId/publish | examiner | Publish; students are fixed from the sections |
| GET | /examiner/courses | examiner | Courses that have at least one section |
| GET | /examiner/sections?course= | examiner | Sections (filtered by course if given) |
| GET | /examiner/students | examiner | Student list (name and roll number) |
| GET | /examiner/dashboard | examiner | Counts, average marking time, resume card |
| GET | /examiner/scripts | examiner | Marking queue. Identity hidden until marked |
| GET | /examiner/scripts/next?after= | examiner | Next script still to mark |
| GET | /examiner/scripts/:subId | examiner | Open a script (records marking start) |
| PUT | /examiner/scripts/:subId/marks/:questionId | examiner | Enter a mark |
| POST | /examiner/scripts/:subId/final | examiner | Final submission (only when fully marked) |
| PUT | /examiner/scripts/:subId/ai/:questionId/:concept | examiner | Accept, edit or ignore an AI suggestion |
| GET | /admin/stats | admin | Dashboard numbers |
| GET | /admin/exams, /admin/exams/:examId | admin | Published exams and their progress (read only) |
| POST | /admin/sections/import | admin | Import sections from parsed rows (re-checked on the server) |
| GET | /admin/sections | admin | Sections with their students |
| GET / POST | /admin/users | admin | List users, or add a user |
| PATCH | /admin/users/:userId | admin | Enable or disable an account |
| PUT | /admin/users/:userId/section | admin | Move a student into one section |
| GET | /admin/audit | admin | Audit trail (latest 500) |
| GET | /admin/records | admin | Final marks export |

There is no route that lets an admin create or publish an exam.

## 5. Rules enforced on the server

These are not only in the browser. The server checks them on every request:

- **Ownership:** an examiner can only read, edit, publish, or mark exams and scripts they created.
  A student can only use their own attempt.
- **Answer key:** MCQ `correctIndex` is never sent to students (exam, start, receipt, and list responses).
- **Anonymous marking:** the roll number and name appear only once a script is `marked` or `final`.
  The examiner's responses never include the student's internal id.
- **Timer:** an attempt ends at `min(start + duration, closing time)`. Saves after that are refused,
  and the attempt is closed with the deadline as its submission time.
- **Published exams are locked.** Students for a published exam are fixed at publish time, so later
  section changes do not move a live exam.
- **Final submission** is allowed only when every question is marked, and it locks the script.
- **Admin is read-only** for exams (monitoring, records, and audit only).
- **Accounts:** passwords are bcrypt hashes. After repeated wrong passwords the account is locked for
  15 minutes. Sign-in limits are per account, so one class on one network is not blocked together.
  A disabled account stops working on its next request.
- **Audit trail:** append-only. Updates and deletes on audit entries are refused by the model.

## 6. Efficiency

- Indexes are declared on the models for each common query (exam lists, the queue, the student's exams,
  unique attempts, unique roll numbers, the dashboard).
- Student lists come from one indexed query on `assignedStudents`, not from scanning all exams.
- Dashboards and counts use aggregations (`$group`), not loops over every document.
- The marking queue leaves out the handwriting strokes, so the list stays small.
- Section import uses bulk upserts (a constant number of round trips, not one per row). Re-importing the
  same file is safe.
- Passwords are hashed once per role for imported accounts, not once per student. bcrypt is slow on purpose.
- Audit entries are written for important events only, not for every autosave.

## 7. Transactions

Section import, adding a user, and moving a student run inside a transaction when `USE_TRANSACTIONS=true`.
Transactions need MongoDB running as a replica set (Atlas works; a local single node needs `--replSet`).
Without transactions the import still repairs itself if re-run, because every write is an upsert.

## 8. Before production

- Set `NODE_ENV=production`, a long random `JWT_SECRET`, real `DEFAULT_PASSWORD_*` values (or none, and
  have admins set passwords), and `CLIENT_ORIGIN` to the real frontend address.
- Serve the API and the frontend over HTTPS. The browser sends the token in a header, so HTTPS protects it.
- Run `npm run seed` only in development. Demo passwords must not reach production.
- Handwriting is stored inside the submission document. That is fine for a pilot. For large numbers of
  scripts, move pages to object storage (S3 or similar) and keep only the key in MongoDB.
- Still to build: password reset by email, forced password change screen, CSV/Excel upload directly on the
  server, pagination on the admin records and audit list, and the AI recognition service (currently a placeholder).
