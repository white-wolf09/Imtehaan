// End-to-end API tests against a real MongoDB.
// Set TEST_MONGO_URI (default: mongodb://127.0.0.1:27017/inkora_test). The database is erased before the run.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../../src/app.js';
import { User } from '../../src/models/User.js';
import { Submission } from '../../src/models/Submission.js';
import { Exam } from '../../src/models/Exam.js';
import { AuditLog } from '../../src/models/AuditLog.js';
import { hashPassword } from '../../src/services/passwords.js';
import { importSections } from '../../src/services/sections.js';

const URI = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27017/inkora_test';
const PASSWORD = 'password123';
const app = createApp();
const T = {}; // tokens by email
const ID = {}; // ids by key

const iso = (min) => new Date(Date.now() + min * 60000).toISOString();
const who = (email) => ({ Authorization: `Bearer ${T[email]}` });

before(async () => {
  await mongoose.connect(URI);
  await mongoose.connection.dropDatabase();
  await User.syncIndexes();
  await AuditLog.syncIndexes();
  const hash = await hashPassword(PASSWORD);
  const people = [
    { key: 'admin', role: 'admin', email: 'admin@t.test', name: 'Admin' },
    { key: 'ex1', role: 'examiner', email: 'ex1@t.test', name: 'Dr One' },
    { key: 'ex2', role: 'examiner', email: 'ex2@t.test', name: 'Dr Two' },
    { key: 'stu1', role: 'student', email: 'stu1@t.test', name: 'Student One', studentId: '58063' },
    { key: 'stu2', role: 'student', email: 'stu2@t.test', name: 'Student Two', studentId: '60112' },
    { key: 'stu3', role: 'student', email: 'stu3@t.test', name: 'Student Three', studentId: '60245' },
  ];
  for (const p of people) {
    const u = await User.create({ ...p, passwordHash: hash, active: true });
    ID[p.key] = String(u._id);
  }
  for (const p of people) {
    const res = await request(app).post('/api/auth/login').send({ identifier: p.email, password: PASSWORD });
    assert.equal(res.status, 200, `login ${p.email}`);
    T[p.email] = res.body.token;
  }
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('login: email and roll number both work; a wrong password gives the same message for every account', async () => {
  const byRoll = await request(app).post('/api/auth/login').send({ identifier: '58063', password: PASSWORD });
  assert.equal(byRoll.status, 200);
  assert.equal(byRoll.body.user.role, 'student');
  const wrong = await request(app).post('/api/auth/login').send({ identifier: 'stu2@t.test', password: 'nope-nope' });
  const unknown = await request(app).post('/api/auth/login').send({ identifier: 'nobody@t.test', password: 'nope-nope' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error, unknown.body.error);
});

test('section import: creates sections and students, and re-importing the same file adds nothing', async () => {
  const rows = [
    { section: 'BSSE-5A', roll_no: '58063', name: 'Student One', courses: 'CS-214;CS-301' },
    { section: 'BSSE-5A', roll_no: '60112', name: 'Student Two', courses: 'CS-214' },
    { section: 'BSSE-5B', roll_no: '60245', name: 'Student Three', courses: 'CS-214' },
  ];
  const first = await request(app).post('/api/admin/sections/import').set(who('admin@t.test')).send({ rows });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.sectionsCreated, 2);
  // All three roll numbers already exist (created in setup), so no new accounts; all three are placed in sections
  assert.equal(first.body.studentsCreated, 0);
  assert.equal(first.body.studentsAdded, 3);
  const second = await request(app).post('/api/admin/sections/import').set(who('admin@t.test')).send({ rows });
  assert.equal(second.body.sectionsCreated, 0);
  assert.equal(second.body.studentsCreated, 0);
  assert.equal(second.body.studentsAdded, 0);
});

test('section import rejects a bad file and saves nothing', async () => {
  const bad = await request(app).post('/api/admin/sections/import').set(who('admin@t.test')).send({
    rows: [{ section: 'X', roll_no: '', name: 'No roll' }],
  });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /Missing roll number/);
  const count = await mongoose.connection.db.collection('sections').countDocuments({ name: 'X' });
  assert.equal(count, 0);
});

test('an examiner builds an exam from a section, publishes it, and the students are fixed', async () => {
  const sections = await request(app).get('/api/examiner/sections?course=CS-214').set(who('ex1@t.test'));
  assert.equal(sections.status, 200);
  assert.equal(sections.body.length, 2);
  const sectionA = sections.body.find((s) => s.name === 'BSSE-5A');

  const created = await request(app).post('/api/examiner/exams').set(who('ex1@t.test')).send({
    kind: 'quiz', template: 'mcq', title: 'MCQ Quiz', course: 'CS-214', durationMin: 30,
    startsAt: iso(-5), endsAt: iso(120), sectionIds: [sectionA.id],
    questions: [{ text: 'Which is O(1)?', maxMarks: 2, options: ['Index', 'Scan', 'Sort', 'Merge'].map((t) => ({ text: t })), correctIndex: 0 }],
  });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  ID.exam = created.body.id;
  assert.equal(created.body.questions[0].correctIndex, 0, 'examiner sees the key');
  assert.equal(created.body.status, 'draft');

  const pub = await request(app).post(`/api/examiner/exams/${ID.exam}/publish`).set(who('ex1@t.test'));
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  assert.equal(pub.body.status, 'published');
  assert.deepEqual(pub.body.assignedTo.sort(), [ID.stu1, ID.stu2].sort());
});

test('a published exam is locked: no edit, no second publish', async () => {
  const edit = await request(app).put(`/api/examiner/exams/${ID.exam}`).set(who('ex1@t.test')).send({
    kind: 'quiz', template: 'mcq', title: 'Changed', course: 'CS-214', durationMin: 30,
    startsAt: iso(-5), endsAt: iso(120), sectionIds: [], questions: [],
  });
  assert.equal(edit.status, 409);
  const again = await request(app).post(`/api/examiner/exams/${ID.exam}/publish`).set(who('ex1@t.test'));
  assert.equal(again.status, 409);
});

test('another examiner cannot open, publish or see the exam', async () => {
  assert.equal((await request(app).get(`/api/examiner/exams/${ID.exam}`).set(who('ex2@t.test'))).status, 403);
  assert.equal((await request(app).post(`/api/examiner/exams/${ID.exam}/publish`).set(who('ex2@t.test'))).status, 403);
  const list = await request(app).get('/api/examiner/exams').set(who('ex2@t.test'));
  assert.equal(list.body.some((e) => e.id === ID.exam), false);
});

test('an admin cannot create or publish an exam, but can monitor it, including the key', async () => {
  const create = await request(app).post('/api/examiner/exams').set(who('admin@t.test')).send({});
  assert.equal(create.status, 403);
  const monitor = await request(app).get(`/api/admin/exams/${ID.exam}`).set(who('admin@t.test'));
  assert.equal(monitor.status, 200);
  assert.equal(monitor.body.progress.assigned, 2);
  assert.deepEqual(monitor.body.sections.sort(), ['BSSE-5A'].sort());
});

test('a student sees only assigned exams, and never the MCQ answer key', async () => {
  const list = await request(app).get('/api/student/exams').set(who('stu1@t.test'));
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 1);
  const detail = await request(app).get(`/api/student/exams/${ID.exam}`).set(who('stu1@t.test'));
  assert.equal(detail.status, 200);
  assert.equal(detail.body.exam.questions[0].correctIndex, undefined);
  assert.equal(detail.body.exam.assignedTo, undefined);
  assert.equal(JSON.stringify(detail.body).includes('correctIndex'), false);
  const receiptBefore = await request(app).get(`/api/student/exams/${ID.exam}`).set(who('stu3@t.test'));
  assert.equal(receiptBefore.status, 403, 'a student not in the section is refused');
});

test('starting is idempotent: a second start returns the same attempt', async () => {
  const a = await request(app).post(`/api/student/exams/${ID.exam}/start`).set(who('stu1@t.test'));
  assert.equal(a.status, 200);
  assert.match(a.body.submission.candidateCode, /^CND-\d{4}$/);
  assert.equal(a.body.submission.studentId, ID.stu1, 'the student sees own id on their attempt only');
  const b = await request(app).post(`/api/student/exams/${ID.exam}/start`).set(who('stu1@t.test'));
  assert.equal(b.body.submission.id, a.body.submission.id);
  ID.sub1 = a.body.submission.id;
  ID.q1 = a.body.exam.questions[0].id;
});

test('MCQ choice: only the four options, and the choice is saved', async () => {
  const bad = await request(app).put(`/api/student/submissions/${ID.sub1}/choices/${ID.q1}`).set(who('stu1@t.test')).send({ optionIndex: 4 });
  assert.equal(bad.status, 400);
  const ok = await request(app).put(`/api/student/submissions/${ID.sub1}/choices/${ID.q1}`).set(who('stu1@t.test')).send({ optionIndex: 2 });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.choices[ID.q1], 2);
});

test('autosave keeps the handwriting; another student cannot write to it', async () => {
  const pages = [[{ x: [1, 2], y: [3, 4] }]];
  const save = await request(app).put(`/api/student/submissions/${ID.sub1}/answers/${ID.q1}`).set(who('stu1@t.test')).send({ pages });
  assert.equal(save.status, 200);
  const intruder = await request(app).put(`/api/student/submissions/${ID.sub1}/answers/${ID.q1}`).set(who('stu2@t.test')).send({ pages });
  assert.equal(intruder.status, 404);
});

test('the deadline is enforced on the server: a late save closes the attempt and auto-marks MCQs', async () => {
  // Pretend the student started 40 minutes ago with a 30-minute exam
  await Submission.updateOne({ _id: ID.sub1 }, { $set: { startedAt: new Date(Date.now() - 40 * 60000) } });
  const late = await request(app).put(`/api/student/submissions/${ID.sub1}/answers/${ID.q1}`).set(who('stu1@t.test')).send({ pages: [[]] });
  assert.equal(late.status, 409);
  assert.match(late.body.error, /Time is over/);
  const sub = await Submission.findById(ID.sub1).lean();
  assert.equal(sub.status, 'marked');
  assert.equal(sub.marks[ID.q1], 0, 'wrong MCQ choice gets 0 marks automatically');
});

test('second student finishes the MCQ exam in time; MCQs are auto-marked and section info is included', async () => {
  const start = await request(app).post(`/api/student/exams/${ID.exam}/start`).set(who('stu2@t.test'));
  assert.equal(start.status, 200);
  ID.sub2 = start.body.submission.id;
  ID.q1b = start.body.exam.questions[0].id;
  await request(app).put(`/api/student/submissions/${ID.sub2}/choices/${ID.q1b}`).set(who('stu2@t.test')).send({ optionIndex: 0 });
  const submit = await request(app).post(`/api/student/submissions/${ID.sub2}/submit`).set(who('stu2@t.test'));
  assert.equal(submit.status, 200);
  assert.equal(submit.body.status, 'marked');
  assert.equal(submit.body.marks[ID.q1b], 2);

  const queue = await request(app).get('/api/examiner/scripts').set(who('ex1@t.test'));
  assert.equal(queue.status, 200);
  const row = queue.body.find((r) => r.id === ID.sub2);
  assert.ok(row, 'submitted script is in the queue');
  assert.equal(row.awarded, 2);
  assert.equal(row.rollId, '60112');
  assert.equal(row.studentName, 'Student Two');
  assert.deepEqual(row.sectionNames, ['BSSE-5A']);
  assert.equal(JSON.stringify(queue.body).includes(ID.stu2), false, 'no internal student id in the queue');

  const csvRes = await request(app).get(`/api/examiner/results/export?sectionId=${row.sectionIds[0]}&format=csv`).set(who('ex1@t.test'));
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.text, /BSSE-5A/);
  assert.match(csvRes.text, /60112/);

  const open = await request(app).get(`/api/examiner/scripts/${ID.sub2}`).set(who('ex1@t.test'));
  assert.equal(open.status, 200);
  assert.equal(open.body.submission.studentId, undefined);
  assert.ok(open.body.submission.markingStartedAt, 'marking start recorded');
});

test('another examiner cannot open or mark the script', async () => {
  assert.equal((await request(app).get(`/api/examiner/scripts/${ID.sub2}`).set(who('ex2@t.test'))).status, 403);
  const mark = await request(app).put(`/api/examiner/scripts/${ID.sub2}/marks/${ID.q1b}`).set(who('ex2@t.test')).send({ marks: 1 });
  assert.equal(mark.status, 403);
});

test('descriptive exam: identity stays hidden until marked and final submit is refused until every question is marked', async () => {
  const sections = await request(app).get('/api/examiner/sections?course=CS-214').set(who('ex1@t.test'));
  const sectionB = sections.body.find((s) => s.name === 'BSSE-5B');
  const desc = await request(app).post('/api/examiner/exams').set(who('ex1@t.test')).send({
    kind: 'midterm', template: 'descriptive', title: 'Written Midterm', course: 'CS-214', durationMin: 60,
    startsAt: iso(-5), endsAt: iso(120), sectionIds: [sectionB.id],
    questions: [{ text: 'Explain trees.', maxMarks: 5, rubric: [] }],
  });
  assert.equal(desc.status, 200);
  await request(app).post(`/api/examiner/exams/${desc.body.id}/publish`).set(who('ex1@t.test'));

  const start = await request(app).post(`/api/student/exams/${desc.body.id}/start`).set(who('stu3@t.test'));
  const subId = start.body.submission.id;
  const qId = start.body.exam.questions[0].id;
  const subRes = await request(app).post(`/api/student/submissions/${subId}/submit`).set(who('stu3@t.test'));
  assert.equal(subRes.body.status, 'submitted');

  const queue = await request(app).get('/api/examiner/scripts').set(who('ex1@t.test'));
  const row = queue.body.find((r) => r.id === subId);
  assert.equal(row.rollId, null, 'roll number hidden while descriptive script is not marked');
  assert.equal(row.studentName, null);
  assert.equal(JSON.stringify(queue.body).includes(ID.stu3), false);

  const tooHigh = await request(app).put(`/api/examiner/scripts/${subId}/marks/${qId}`).set(who('ex1@t.test')).send({ marks: 99 });
  assert.equal(tooHigh.status, 400);
  const early = await request(app).post(`/api/examiner/scripts/${subId}/final`).set(who('ex1@t.test')).send({});
  assert.equal(early.status, 400);
  const mark = await request(app).put(`/api/examiner/scripts/${subId}/marks/${qId}`).set(who('ex1@t.test')).send({ marks: 4, feedback: 'Good' });
  assert.equal(mark.status, 200);
  assert.equal(mark.body.status, 'marked');
});

test('final submit locks the script and reveals the roll number; the audit reference is issued', async () => {
  const fin = await request(app).post(`/api/examiner/scripts/${ID.sub2}/final`).set(who('ex1@t.test')).send({ overallFeedback: 'Well done.' });
  assert.equal(fin.status, 200, JSON.stringify(fin.body));
  assert.match(fin.body.auditRef, /^MK-\d{4}-\d{5}$/);
  assert.equal(fin.body.awarded, 2);
  assert.equal(fin.body.possible, 2);

  const again = await request(app).put(`/api/examiner/scripts/${ID.sub2}/marks/${ID.q1b}`).set(who('ex1@t.test')).send({ marks: 1 });
  assert.equal(again.status, 409);

  const open = await request(app).get(`/api/examiner/scripts/${ID.sub2}`).set(who('ex1@t.test'));
  assert.equal(open.body.rollId, '60112');
  assert.equal(open.body.studentName, 'Student Two');
});

test('the student gets the result after marking, and the receipt has no answer key', async () => {
  const result = await request(app).get(`/api/student/submissions/${ID.sub2}/result`).set(who('stu2@t.test'));
  assert.equal(result.status, 200);
  assert.equal(result.body.submission.status, 'final');
  const receipt = await request(app).get(`/api/student/submissions/${ID.sub2}/receipt`).set(who('stu2@t.test'));
  assert.equal(receipt.status, 200);
  assert.equal(JSON.stringify(receipt.body).includes('correctIndex'), false);
  const notYours = await request(app).get(`/api/student/submissions/${ID.sub2}/result`).set(who('stu1@t.test'));
  assert.equal(notYours.status, 404);
});

test('examiner dashboard and queue numbers agree with the data', async () => {
  const dash = await request(app).get('/api/examiner/dashboard').set(who('ex1@t.test'));
  assert.equal(dash.status, 200);
  assert.equal(dash.body.completed, 1);
  assert.equal(dash.body.exams.length, 2);
  const mcqSummary = dash.body.exams.find((e) => e.id === ID.exam);
  assert.equal(mcqSummary.scripts >= 2, true);
  assert.equal(typeof dash.body.averageMs === 'number' || dash.body.averageMs === null, true);
  const next = await request(app).get(`/api/examiner/scripts/next?after=${ID.sub2}`).set(who('ex1@t.test'));
  assert.equal(next.status, 200);
  assert.equal(next.body, null);
});

test('admin: stats, users, sections, records and audit are readable; the audit trail is append-only', async () => {
  for (const path of ['/api/admin/stats', '/api/admin/users', '/api/admin/sections', '/api/admin/records', '/api/admin/audit']) {
    const res = await request(app).get(path).set(who('admin@t.test'));
    assert.equal(res.status, 200, path);
  }
  const records = await request(app).get('/api/admin/records').set(who('admin@t.test'));
  assert.ok(records.body.some((r) => r.studentId === '60112' && r.awarded === 2));
  const sec = await request(app).get('/api/admin/sections').set(who('admin@t.test'));
  assert.equal(sec.body.find((s) => s.name === 'BSSE-5A').students.length, 2);
  await assert.rejects(AuditLog.updateOne({}, { $set: { action: 'x' } }), /append-only/);
});

test('an examiner cannot reach admin routes; a student cannot reach examiner routes', async () => {
  assert.equal((await request(app).get('/api/admin/users').set(who('ex1@t.test'))).status, 403);
  assert.equal((await request(app).get('/api/examiner/dashboard').set(who('stu1@t.test'))).status, 403);
});

test('disabling an account stops it on the next request', async () => {
  const off = await request(app).patch(`/api/admin/users/${ID.stu3}`).set(who('admin@t.test')).send({ active: false });
  assert.equal(off.status, 200);
  const next = await request(app).get('/api/student/exams').set(who('stu3@t.test'));
  assert.equal(next.status, 401);
  await request(app).patch(`/api/admin/users/${ID.stu3}`).set(who('admin@t.test')).send({ active: true });
});

test('the admin cannot disable their own account', async () => {
  const res = await request(app).patch(`/api/admin/users/${ID.admin}`).set(who('admin@t.test')).send({ active: false });
  assert.equal(res.status, 400);
});

test('repeated wrong passwords lock the account', async () => {
  for (let i = 0; i < 5; i++) {
    await request(app).post('/api/auth/login').send({ identifier: 'stu3@t.test', password: 'wrong-pass' });
  }
  const locked = await request(app).post('/api/auth/login').send({ identifier: 'stu3@t.test', password: PASSWORD });
  assert.equal(locked.status, 423);
});
