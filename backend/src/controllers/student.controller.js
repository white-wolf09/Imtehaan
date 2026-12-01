import { Exam } from '../models/Exam.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { audit } from '../services/audit.js';
import { attemptOf, requireId } from '../services/access.js';
import { asyncHandler, badRequest, conflict, forbidden, notFound, HttpError } from '../lib/errors.js';
import { candidateCode } from '../lib/ids.js';
import { examWindow, deadlineFor } from '../lib/time.js';
import { presentExam, presentSubmission } from '../lib/presenters.js';
import { awardedOf, totalMarks, checkOptionIndex, autoMarkMcq } from '../lib/rules.js';

const MAX_PAGES_BYTES = 3 * 1024 * 1024; // one question's handwriting per save

const assignedQuery = (examId, studentId) => ({ _id: examId, status: 'published', assignedStudents: studentId });

// Closes the attempt automatically once the deadline has passed. Returns true if it closed now.
async function closeIfExpired(sub, exam) {
  if (sub.status !== 'in_progress') return false;
  const deadline = deadlineFor(sub, exam);
  if (Date.now() <= deadline) return false;
  const { marks, allMarked } = autoMarkMcq(exam, sub);
  const patch = { status: allMarked ? 'marked' : 'submitted', submittedAt: new Date(deadline) };
  if (Object.keys(marks).length > 0) patch.marks = marks;
  await Submission.updateOne({ _id: sub._id, status: 'in_progress' }, { $set: patch });
  return true;
}

// Every write from the student goes through this: it must be their attempt, still open, and before the deadline
async function openAttempt(subId, studentId) {
  const { sub, exam } = await attemptOf(subId, studentId);
  if (sub.status !== 'in_progress') throw conflict('Script is already submitted');
  if (await closeIfExpired(sub, exam)) throw conflict('Time is over. Your script has been submitted.');
  return { sub, exam };
}

const questionOf = (exam, questionId) => {
  requireId(questionId, 'question');
  const question = exam.questions.find((q) => String(q._id) === questionId);
  if (!question) throw notFound('Question not found');
  return question;
};

export const listExams = asyncHandler(async (req, res) => {
  const studentId = req.user._id;
  const exams = await Exam.find({ status: 'published', assignedStudents: studentId }).sort({ startsAt: 1 }).lean();
  const subs = await Submission.find({ studentId, examId: { $in: exams.map((e) => e._id) } })
    .select('examId status marks')
    .lean();
  const byExam = new Map(subs.map((s) => [String(s.examId), s]));

  res.json(
    exams.map((e) => {
      const s = byExam.get(String(e._id));
      return {
        ...presentExam(e, { student: true }),
        window: examWindow(e),
        status: s ? s.status : 'not_started',
        submissionId: s ? String(s._id) : null,
        awarded: s ? awardedOf(s.marks) : 0,
        possibleMarks: totalMarks(e.questions),
      };
    })
  );
});

export const getExam = asyncHandler(async (req, res) => {
  const exam = await Exam.findOne(assignedQuery(requireId(req.params.examId, 'exam'), req.user._id)).lean();
  if (!exam) throw forbidden('This exam is not assigned to you');
  const sub = await Submission.findOne({ examId: exam._id, studentId: req.user._id }).lean();
  res.json({
    exam: presentExam(exam, { student: true }),
    submission: sub ? presentSubmission(sub, { student: true }) : null,
    window: examWindow(exam),
  });
});

// Starting creates the attempt once. Opening it again resumes the same attempt.
export const startOrResume = asyncHandler(async (req, res) => {
  const studentId = req.user._id;
  const examId = requireId(req.params.examId, 'exam');
  const exam = await Exam.findOne(assignedQuery(examId, studentId)).lean();
  if (!exam) throw forbidden('This exam is not assigned to you');

  let sub = await Submission.findOne({ examId, studentId }).lean();
  if (!sub) {
    const w = examWindow(exam);
    if (w === 'upcoming') throw badRequest('This exam has not started yet');
    if (w === 'closed') throw badRequest('The exam window has closed');

    // A second request can race this one; the unique index makes sure only one attempt is kept
    for (let attempt = 0; attempt < 5 && !sub; attempt++) {
      try {
        sub = (await Submission.create({ examId, studentId, candidateCode: candidateCode(), status: 'in_progress', startedAt: new Date() })).toObject();
      } catch (err) {
        if (err.code !== 11000) throw err;
        sub = await Submission.findOne({ examId, studentId }).lean(); // already created by the other request
      }
    }
    if (!sub) throw conflict('Could not start the exam. Try again.');
    await audit(studentId, 'exam_start', exam.title);
  }

  res.json({ exam: presentExam(exam, { student: true }), submission: presentSubmission(sub, { student: true }) });
});

export const saveAnswer = asyncHandler(async (req, res) => {
  const { pages } = req.body;
  if (Buffer.byteLength(JSON.stringify(pages)) > MAX_PAGES_BYTES) throw new HttpError(413, 'Handwriting for this question is too large');
  const { sub, exam } = await openAttempt(req.params.subId, req.user._id);
  const question = questionOf(exam, req.params.questionId);

  const now = new Date();
  const res2 = await Submission.updateOne(
    { _id: sub._id, status: 'in_progress' },
    { $set: { [`answers.${question._id}`]: pages, lastSavedAt: now } }
  );
  if (res2.matchedCount === 0) throw conflict('Script is already submitted');
  res.json({ savedAt: now.toISOString() });
});

export const saveMcqChoice = asyncHandler(async (req, res) => {
  const { sub, exam } = await openAttempt(req.params.subId, req.user._id);
  const question = questionOf(exam, req.params.questionId);
  checkOptionIndex(question, req.body.optionIndex);

  await Submission.updateOne({ _id: sub._id, status: 'in_progress' }, { $set: { [`choices.${question._id}`]: req.body.optionIndex } });
  const fresh = await Submission.findById(sub._id).select('choices').lean();
  res.json({ choices: fresh.choices ?? {} });
});

export const toggleDone = asyncHandler(async (req, res) => {
  const { sub, exam } = await openAttempt(req.params.subId, req.user._id);
  const questionId = String(questionOf(exam, req.params.questionId)._id);
  const isDone = (sub.doneQuestions ?? []).includes(questionId);
  const update = isDone ? { $pull: { doneQuestions: questionId } } : { $addToSet: { doneQuestions: questionId } };
  const updated = await Submission.findByIdAndUpdate(sub._id, update, { new: true }).lean();
  res.json(presentSubmission(updated, { student: true }));
});

export const submit = asyncHandler(async (req, res) => {
  const { sub, exam } = await attemptOf(req.params.subId, req.user._id);
  if (sub.status === 'in_progress') {
    const now = Date.now();
    const deadline = deadlineFor(sub, exam);
    // Submitting after the deadline records the deadline as the submission time
    const submittedAt = now > deadline ? new Date(deadline) : new Date(now);
    const { marks, allMarked } = autoMarkMcq(exam, sub);
    const patch = { status: allMarked ? 'marked' : 'submitted', submittedAt };
    if (Object.keys(marks).length > 0) patch.marks = marks;
    const done = await Submission.findOneAndUpdate(
      { _id: sub._id, status: 'in_progress' },
      { $set: patch },
      { new: true }
    ).lean();
    if (done) await audit(req.user._id, 'submit', exam.title);
  }
  const latest = await Submission.findById(sub._id).lean();
  res.json(presentSubmission(latest, { student: true }));
});

// Receipt after submission. Shows the student view of the exam (no answer key).
export const receipt = asyncHandler(async (req, res) => {
  const { sub, exam } = await attemptOf(req.params.subId, req.user._id);
  if (sub.status === 'in_progress') throw badRequest('This script has not been submitted yet');
  const student = await User.findById(sub.studentId).select('name studentId').lean();
  res.json({
    submission: presentSubmission(sub, { student: true }),
    exam: presentExam(exam, { student: true }),
    studentName: student?.name ?? '',
    studentId: student?.studentId ?? '',
  });
});

// Results are released only when the examiner has marked every question
export const result = asyncHandler(async (req, res) => {
  const { sub, exam } = await attemptOf(req.params.subId, req.user._id);
  if (sub.status !== 'marked' && sub.status !== 'final') throw badRequest('Results are not released yet');
  res.json({ submission: presentSubmission(sub, { student: true }), exam: presentExam(exam, { student: true }) });
});
