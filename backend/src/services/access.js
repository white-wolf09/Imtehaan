// Ownership checks. Every route that touches an exam or script goes through here,
// so an examiner can never reach another examiner's work, and a student never reaches another student's attempt.
import { Exam } from '../models/Exam.js';
import { Submission } from '../models/Submission.js';
import { notFound, forbidden, badRequest } from '../lib/errors.js';
import { isObjectId } from '../lib/ids.js';

export function requireId(value, label = 'id') {
  if (!isObjectId(value)) throw badRequest(`Invalid ${label}`);
  return value;
}

export async function examOwnedBy(examId, examinerId) {
  requireId(examId, 'exam');
  const exam = await Exam.findById(examId).lean();
  if (!exam) throw notFound('Exam not found');
  if (String(exam.examinerId) !== String(examinerId)) throw forbidden('You are not the examiner for this exam');
  return exam;
}

// Submission plus its exam, checked against the examiner who owns the exam
export async function submissionOwnedBy(subId, examinerId) {
  requireId(subId, 'script');
  const sub = await Submission.findById(subId).lean();
  if (!sub) throw notFound('Submission not found');
  const exam = await Exam.findById(sub.examId).lean();
  if (!exam) throw notFound('Exam not found');
  if (String(exam.examinerId) !== String(examinerId)) throw forbidden('You are not the examiner for this exam');
  return { sub, exam };
}

// A student's own attempt, with the exam it belongs to
export async function attemptOf(subId, studentId) {
  requireId(subId, 'submission');
  const sub = await Submission.findOne({ _id: subId, studentId }).lean();
  if (!sub) throw notFound('Submission not found');
  const exam = await Exam.findById(sub.examId).lean();
  if (!exam) throw notFound('Exam not found');
  return { sub, exam };
}
