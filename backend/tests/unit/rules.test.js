import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateExam, markFromInput, checkOptionIndex, totalMarks, awardedOf, autoMarkMcq } from '../../src/lib/rules.js';
import { parseSectionRows } from '../../src/lib/sectionRows.js';
import { deadlineFor, examWindow } from '../../src/lib/time.js';
import { presentQuestion, presentSubmission } from '../../src/lib/presenters.js';
import { HttpError } from '../../src/lib/errors.js';

const future = (min) => new Date(Date.now() + min * 60000).toISOString();
const base = (over = {}) => ({
  title: 'Quiz 1', course: 'CS-214', kind: 'quiz', template: 'descriptive', durationMin: 30,
  startsAt: future(-5), endsAt: future(60), questions: [{ text: 'Define a stack', maxMarks: 5, rubric: [] }], ...over,
});
const mcq = (correctIndex = 0) => ({
  q: { text: 'Which is O(1)?', maxMarks: 2, options: ['A', 'B', 'C', 'D'].map((t) => ({ text: t })), correctIndex },
});

test('a valid exam passes', () => {
  assert.doesNotThrow(() => validateExam(base()));
});

test('questions must have marks: blank marks are rejected with a clear message', () => {
  assert.throws(() => validateExam(base({ questions: [{ text: 'Q', maxMarks: '', rubric: [] }] })), /Enter the marks for question 1/);
  assert.throws(() => validateExam(base({ questions: [{ text: 'Q', maxMarks: 0, rubric: [] }] })), /more than 0 marks/);
});

test('end time must be after start time', () => {
  assert.throws(() => validateExam(base({ startsAt: future(60), endsAt: future(10) })), /end time must be after/);
});

test('MCQ needs exactly four options and a marked correct option', () => {
  const q = mcq().q;
  assert.doesNotThrow(() => validateExam(base({ template: 'mcq', questions: [q] })));
  assert.throws(() => validateExam(base({ template: 'mcq', questions: [{ ...q, options: q.options.slice(0, 3) }] })), /needs 4 options/);
  assert.throws(() => validateExam(base({ template: 'mcq', questions: [{ ...q, correctIndex: undefined }] })), /mark the correct option/);
});

test('rubric points must add up to the question marks', () => {
  const q = { text: 'Q', maxMarks: 5, rubric: [{ text: 'a', points: 2 }, { text: 'b', points: 2 }] };
  assert.throws(() => validateExam(base({ questions: [q] })), /add up to 4/);
});

test('written marks must stay between 0 and the question marks', () => {
  const question = { maxMarks: 5, rubric: [] };
  assert.equal(markFromInput(question, { marks: 3 }).value, 3);
  assert.throws(() => markFromInput(question, { marks: 6 }), /between 0 and 5/);
  assert.throws(() => markFromInput(question, { marks: '' }), /between 0 and 5/);
});

test('rubric questions take the points of the ticked criteria only', () => {
  const question = { maxMarks: 4, rubric: [{ _id: 'aaa', points: 1 }, { _id: 'bbb', points: 3 }] };
  assert.equal(markFromInput(question, { rubricIds: ['aaa', 'bbb'] }).value, 4);
  assert.throws(() => markFromInput(question, { rubricIds: ['zzz'] }), /Unknown rubric item/);
});

test('MCQ choice must be one of the four options', () => {
  const question = { options: [1, 2, 3, 4] };
  assert.doesNotThrow(() => checkOptionIndex(question, 3));
  assert.throws(() => checkOptionIndex(question, 4), /Unknown option/);
  assert.throws(() => checkOptionIndex({}, 0), /no options/);
});

test('totals add up', () => {
  assert.equal(totalMarks([{ maxMarks: 4 }, { maxMarks: 7 }]), 11);
  assert.equal(awardedOf({ a: 3, b: 5 }), 8);
});

test('the timer stops at the closing time even if the duration is longer', () => {
  const end = new Date('2026-11-23T14:00:00').getTime();
  const exam = { durationMin: 30, endsAt: new Date(end) };
  const startedLate = { startedAt: new Date(end - 2 * 60000) }; // 2 minutes before close
  assert.equal(deadlineFor(startedLate, exam), end);
  const startedEarly = { startedAt: new Date(end - 45 * 60000) };
  assert.equal(deadlineFor(startedEarly, exam), startedEarly.startedAt.getTime() + 30 * 60000);
});

test('exam window: upcoming, live, closed', () => {
  const exam = { startsAt: new Date(1000), endsAt: new Date(2000) };
  assert.equal(examWindow(exam, 500), 'upcoming');
  assert.equal(examWindow(exam, 1500), 'live');
  assert.equal(examWindow(exam, 2500), 'closed');
});

test('section file: valid rows group into sections with several courses', () => {
  const p = parseSectionRows([
    { section: 'BSSE-5A', roll_no: '58063', name: 'Faheem', courses: 'CS-214;CS-301' },
    { section: 'BSSE-5A', roll_no: '60112', name: 'Hira', courses: 'CS-214' },
  ]);
  assert.equal(p.errors.length, 0);
  assert.equal(p.sections[0].nameKey, 'BSSE-5A');
  assert.deepEqual(p.sections[0].courses, ['CS-214', 'CS-301']);
  assert.equal(p.students.length, 2);
});

test('section file: missing fields and duplicate roll numbers are reported with line numbers', () => {
  const p = parseSectionRows([
    { section: '', roll_no: '1', name: 'No section' },
    { section: 'A', roll_no: '2', name: 'x' },
    { section: 'A', roll_no: '2', name: 'dup' },
  ]);
  assert.equal(p.errors[0].line, 2);
  assert.match(p.errors[1].message, /appears twice/);
});

test('a student never receives the MCQ answer key, the examiner does', () => {
  const q = { _id: 'q1', text: 'Which?', maxMarks: 2, options: [{ _id: 'o1', text: 'A' }], correctIndex: 0 };
  assert.equal(presentQuestion(q, { keyVisible: false }).correctIndex, undefined);
  assert.equal(presentQuestion(q, { keyVisible: true }).correctIndex, 0);
});

test('the examiner view of a submission never contains the student identity', () => {
  const sub = { _id: 's1', examId: 'e1', studentId: 'stu1', candidateCode: 'CND-1234', status: 'submitted', startedAt: new Date(), marks: {} };
  const examinerView = presentSubmission(sub);
  assert.equal('studentId' in examinerView, false);
  assert.equal(presentSubmission(sub, { student: true }).studentId, 'stu1');
});

test('HttpError carries the status code', () => {
  const err = new HttpError(409, 'conflict');
  assert.equal(err.status, 409);
  assert.ok(err instanceof Error);
});

test('autoMarkMcq scores correct, wrong, and unanswered MCQs without touching written questions', () => {
  const mcqExam = {
    template: 'mcq',
    questions: [
      { _id: 'q1', maxMarks: 2, options: [{ text: 'A' }, { text: 'B' }], correctIndex: 1 },
      { _id: 'q2', maxMarks: 3, options: [{ text: 'A' }, { text: 'B' }], correctIndex: 0 },
      { _id: 'q3', maxMarks: 5, options: [{ text: 'A' }, { text: 'B' }], correctIndex: 1 },
    ],
  };
  const res = autoMarkMcq(mcqExam, { choices: { q1: 1, q2: 1 }, marks: {} });
  assert.deepEqual(res.marks, { q1: 2, q2: 0, q3: 0 });
  assert.equal(res.allMarked, true);
  assert.equal(res.changed, true);

  const writtenExam = {
    template: 'descriptive',
    questions: [{ _id: 'w1', maxMarks: 10 }],
  };
  const writtenRes = autoMarkMcq(writtenExam, { choices: {}, marks: {} });
  assert.deepEqual(writtenRes.marks, {});
  assert.equal(writtenRes.allMarked, false);
  assert.equal(writtenRes.changed, false);
});
