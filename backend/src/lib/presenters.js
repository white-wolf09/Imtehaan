// Turns database documents into the shapes the React pages expect.
// Anything a role must not see is removed here, in one place.
import { idOf } from './ids.js';
import { examWindow } from './time.js';
import { totalMarks, awardedOf } from './rules.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);

// keyVisible: the examiner and admin see the correct option. Students never do.
export function presentQuestion(q, { keyVisible }) {
  const out = {
    id: idOf(q._id),
    title: q.title ?? '',
    text: q.text,
    note: q.note ?? '',
    maxMarks: q.maxMarks,
    keywords: q.keywords ?? [],
    rubric: (q.rubric ?? []).map((r) => ({ id: idOf(r._id), text: r.text, points: r.points })),
  };
  if (q.options?.length) {
    out.options = q.options.map((o) => ({ id: idOf(o._id), text: o.text }));
    if (keyVisible) out.correctIndex = q.correctIndex;
  }
  return out;
}

export function presentExam(e, { student = false, withAssigned = true } = {}) {
  const out = {
    id: idOf(e._id),
    title: e.title,
    course: e.course,
    subject: e.subject ?? '',
    kind: e.kind,
    template: e.template,
    status: e.status,
    published: e.status === 'published',
    durationMin: e.durationMin,
    startsAt: iso(e.startsAt),
    endsAt: iso(e.endsAt),
    sectionIds: (e.sectionIds ?? []).map(idOf),
    questions: (e.questions ?? []).map((q) => presentQuestion(q, { keyVisible: !student })),
    createdAt: iso(e.createdAt),
    publishedAt: iso(e.publishedAt),
  };
  if (!student) out.examinerId = idOf(e.examinerId?._id ?? e.examinerId);
  if (!student && withAssigned) out.assignedTo = (e.assignedStudents ?? []).map(idOf);
  return out;
}

// Submissions: the examiner never gets studentId. The student gets their own.
export function presentSubmission(s, { student = false } = {}) {
  const out = {
    id: idOf(s._id),
    examId: idOf(s.examId),
    candidateCode: s.candidateCode,
    status: s.status,
    startedAt: iso(s.startedAt),
    submittedAt: iso(s.submittedAt),
    lastSavedAt: iso(s.lastSavedAt),
    answers: s.answers ?? {},
    choices: s.choices ?? {},
    doneQuestions: s.doneQuestions ?? [],
    marks: s.marks ?? {},
    rubric: s.rubric ?? {},
    feedback: s.feedback ?? {},
    aiReview: s.aiReview ?? {},
    markingStartedAt: iso(s.markingStartedAt),
    finalizedAt: iso(s.finalizedAt),
    auditRef: s.auditRef ?? null,
    overallFeedback: s.overallFeedback ?? '',
  };
  if (student) out.studentId = idOf(s.studentId);
  return out;
}

export function presentUser(u) {
  return {
    id: idOf(u._id),
    name: u.name,
    email: u.email,
    role: u.role,
    studentId: u.studentId ?? undefined,
    programme: u.programme ?? undefined,
    title: u.title ?? undefined,
    dept: u.dept ?? undefined,
    active: u.active !== false,
  };
}

// Window and totals used by the lists
export function examSummary(e, extra = {}) {
  return {
    ...presentExam(e, { student: false }),
    window: examWindow(e),
    totalMarks: totalMarks(e.questions ?? []),
    ...extra,
  };
}

export { awardedOf, totalMarks };
