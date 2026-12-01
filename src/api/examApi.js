import { getDb, persist, uid, logAudit } from './mockDb.js';

// Every function resolves asynchronously and returns a copy, like an HTTP call.
// Each check below mirrors a server-side role or ownership check (NFR-3).
const reply = (value) => new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), 120));

const userById = (id) => getDb().users.find((u) => u.id === id);
const userName = (id) => userById(id)?.name ?? 'Unknown';

function examById(id) {
  const exam = getDb().exams.find((e) => e.id === id);
  if (!exam) throw new Error('Exam not found');
  return exam;
}

function subById(id) {
  const sub = getDb().submissions.find((s) => s.id === id);
  if (!sub) throw new Error('Submission not found');
  return sub;
}

function requireRole(userId, role) {
  const user = userById(userId);
  if (!user || user.role !== role) throw new Error('You do not have permission for this action');
  return user;
}

function assertStudentOwns(sub, studentId) {
  if (sub.studentId !== studentId) throw new Error('This is not your script');
}

function assertExaminer(exam, examinerId) {
  if (exam.examinerId !== examinerId) throw new Error('You are not the examiner for this exam');
}

export const totalMarks = (exam) => exam.questions.reduce((s, q) => s + q.maxMarks, 0);
export const awardedOf = (sub) => Object.values(sub.marks).reduce((s, m) => s + m, 0);

// Removes the student identity so the examiner marks anonymously (proposal, Section 5 module 6)
function anonymise(sub) {
  const { studentId, ...rest } = sub;
  return rest;
}

// 'upcoming' before the window opens, 'closed' after it ends, otherwise 'live'
export function examWindow(exam, nowMs = Date.now()) {
  if (nowMs < Date.parse(exam.startsAt)) return 'upcoming';
  if (nowMs > Date.parse(exam.endsAt)) return 'closed';
  return 'live';
}

// ---------- Student ----------

export async function listStudentExams(studentId) {
  const db = getDb();
  const list = db.exams
    .filter((e) => e.published && e.assignedTo.includes(studentId))
    .map((e) => {
      const sub = db.submissions.find((s) => s.examId === e.id && s.studentId === studentId);
      return {
        ...e,
        window: examWindow(e),
        status: sub ? sub.status : 'not_started',
        submissionId: sub ? sub.id : null,
        awarded: sub ? awardedOf(sub) : 0,
        possibleMarks: totalMarks(e),
      };
    });
  return reply(list);
}

export async function getExamForStudent(studentId, examId) {
  const exam = examById(examId);
  if (!exam.published || !exam.assignedTo.includes(studentId)) throw new Error('This exam is not assigned to you');
  const submission = getDb().submissions.find((s) => s.examId === examId && s.studentId === studentId) ?? null;
  return reply({ exam, submission, window: examWindow(exam) });
}

export async function startOrResumeExam(studentId, examId) {
  const exam = examById(examId);
  if (!exam.published || !exam.assignedTo.includes(studentId)) throw new Error('This exam is not assigned to you');
  const db = getDb();
  let sub = db.submissions.find((s) => s.examId === examId && s.studentId === studentId);
  if (!sub) {
    const w = examWindow(exam);
    if (w === 'upcoming') throw new Error('This exam has not started yet');
    if (w === 'closed') throw new Error('The exam window has closed');
    sub = {
      id: uid('sub'),
      examId,
      studentId,
      candidateCode: `CND-${String(Math.floor(1000 + Math.random() * 8999))}`,
      status: 'in_progress',
      startedAt: new Date().toISOString(),
      submittedAt: null,
      lastSavedAt: null,
      answers: {},
      doneQuestions: [],
      marks: {},
      rubric: {},
      feedback: {},
      aiReview: {},
    };
    db.submissions.push(sub);
    logAudit(studentId, 'exam_start', exam.title);
  }
  return reply({ exam, submission: sub });
}

export async function saveAnswer(studentId, submissionId, questionId, pages) {
  const sub = subById(submissionId);
  assertStudentOwns(sub, studentId);
  if (sub.status !== 'in_progress') throw new Error('Script is already submitted');
  sub.answers[questionId] = pages;
  sub.lastSavedAt = new Date().toISOString();
  logAudit(studentId, 'autosave', questionId);
  persist();
  return reply({ savedAt: sub.lastSavedAt });
}

export async function toggleQuestionDone(studentId, submissionId, questionId) {
  const sub = subById(submissionId);
  assertStudentOwns(sub, studentId);
  if (sub.status !== 'in_progress') throw new Error('Script is already submitted');
  const current = sub.doneQuestions ?? [];
  sub.doneQuestions = current.includes(questionId) ? current.filter((id) => id !== questionId) : [...current, questionId];
  persist();
  return reply(sub);
}

export async function submitExam(studentId, submissionId) {
  const sub = subById(submissionId);
  assertStudentOwns(sub, studentId);
  if (sub.status === 'in_progress') {
    sub.status = 'submitted';
    sub.submittedAt = new Date().toISOString();
    logAudit(studentId, 'submit', examById(sub.examId).title);
  }
  return reply(sub);
}

export async function getReceipt(studentId, submissionId) {
  const sub = subById(submissionId);
  assertStudentOwns(sub, studentId);
  if (sub.status === 'in_progress') throw new Error('This script has not been submitted yet');
  const student = userById(sub.studentId);
  return reply({
    submission: sub,
    exam: examById(sub.examId),
    studentName: student?.name ?? '',
    studentId: student?.studentId ?? '',
  });
}

// Results appear only when every question has been marked
export async function getStudentResult(studentId, submissionId) {
  const sub = subById(submissionId);
  assertStudentOwns(sub, studentId);
  if (sub.status !== 'marked') throw new Error('Results are not released yet');
  return reply({ submission: sub, exam: examById(sub.examId) });
}

// ---------- Examiner ----------

export async function listScriptsForExaminer(examinerId) {
  requireRole(examinerId, 'examiner');
  const rows = getDb()
    .submissions.filter((s) => s.status !== 'in_progress')
    .filter((s) => examById(s.examId).examinerId === examinerId)
    .map((s) => {
      const exam = examById(s.examId);
      return {
        id: s.id,
        candidateCode: s.candidateCode,
        examId: exam.id,
        examTitle: exam.title,
        course: exam.course,
        submittedAt: s.submittedAt,
        status: s.status,
        markedCount: Object.keys(s.marks).length,
        questionCount: exam.questions.length,
        awarded: awardedOf(s),
        possible: totalMarks(exam),
      };
    });
  rows.sort((a, b) => (a.status === 'marked') - (b.status === 'marked') || b.submittedAt.localeCompare(a.submittedAt));
  return reply(rows);
}

export async function getScriptForExaminer(examinerId, submissionId) {
  requireRole(examinerId, 'examiner');
  const sub = subById(submissionId);
  const exam = examById(sub.examId);
  assertExaminer(exam, examinerId);
  if (sub.status === 'in_progress') throw new Error('This script has not been submitted yet');
  logAudit(examinerId, 'examiner_access', `${sub.candidateCode} · ${exam.title}`);
  const { assignedTo, ...examPublic } = exam;
  return reply({ submission: anonymise(sub), exam: examPublic, candidateCode: sub.candidateCode });
}

export async function saveMarks(examinerId, submissionId, questionId, { marks, feedback, rubricIds }) {
  requireRole(examinerId, 'examiner');
  const sub = subById(submissionId);
  const exam = examById(sub.examId);
  assertExaminer(exam, examinerId);
  const question = exam.questions.find((q) => q.id === questionId);
  if (!question) throw new Error('Question not found');

  let value;
  if (question.rubric?.length) {
    // With a rubric, the mark is the sum of the points for the criteria ticked
    const ids = Array.isArray(rubricIds) ? rubricIds : [];
    if (!ids.every((id) => question.rubric.some((r) => r.id === id))) throw new Error('Unknown rubric item');
    value = ids.reduce((s, id) => s + question.rubric.find((r) => r.id === id).points, 0);
    sub.rubric[questionId] = ids;
  } else {
    value = Number(marks);
    if (marks === '' || marks === undefined || Number.isNaN(value) || value < 0 || value > question.maxMarks) {
      throw new Error(`Marks must be between 0 and ${question.maxMarks}`);
    }
  }

  sub.marks[questionId] = value;
  sub.feedback[questionId] = (feedback ?? '').slice(0, 2000);
  sub.status = exam.questions.every((q) => sub.marks[q.id] !== undefined) ? 'marked' : 'submitted';
  logAudit(examinerId, 'marks_entry', `${sub.candidateCode} · ${question.title} = ${value}/${question.maxMarks}`);
  return reply(anonymise(sub));
}

// AI output is a suggestion. Decisions are stored separately from marks (NFR-4).
export async function setAiDecision(examinerId, submissionId, questionId, concept, decision) {
  requireRole(examinerId, 'examiner');
  const sub = subById(submissionId);
  assertExaminer(examById(sub.examId), examinerId);
  const review = sub.aiReview[questionId];
  if (!review) throw new Error('No AI output for this question');
  if (!['accepted', 'edited', 'ignored'].includes(decision.state)) throw new Error('Unknown decision');
  review.decisions[concept] = { state: decision.state, note: (decision.note ?? '').slice(0, 300) };
  persist();
  return reply(review);
}

// ---------- Administrator ----------

export async function dashboardStats(adminId) {
  requireRole(adminId, 'admin');
  const db = getDb();
  const now = Date.now();
  const subs = db.submissions.filter((s) => s.status !== 'in_progress');
  return reply({
    examsLive: db.exams.filter((e) => examWindow(e, now) === 'live').length,
    examsTotal: db.exams.length,
    scriptsAwaiting: subs.filter((s) => s.status === 'submitted').length,
    scriptsMarked: subs.filter((s) => s.status === 'marked').length,
    students: db.users.filter((u) => u.role === 'student' && u.active !== false).length,
    examiners: db.users.filter((u) => u.role === 'examiner').length,
    recentAudit: [...db.audit].reverse().slice(0, 6).map((a) => ({ ...a, userName: userName(a.userId) })),
  });
}

export async function listExamsAdmin(adminId) {
  requireRole(adminId, 'admin');
  const db = getDb();
  return reply(
    db.exams.map((e) => {
      const subs = db.submissions.filter((s) => s.examId === e.id && s.status !== 'in_progress');
      return {
        ...e,
        window: examWindow(e),
        submittedCount: subs.length,
        awaitingCount: subs.filter((s) => s.status === 'submitted').length,
        examinerName: userName(e.examinerId),
        totalMarks: totalMarks(e),
      };
    })
  );
}

export async function getExamAdmin(adminId, examId) {
  requireRole(adminId, 'admin');
  return reply(examById(examId));
}

function validateExam(data) {
  if (!data.title?.trim()) throw new Error('Enter an exam title');
  if (!data.course?.trim()) throw new Error('Enter a course code');
  if (!Number.isInteger(Number(data.durationMin)) || data.durationMin < 1 || data.durationMin > 300) {
    throw new Error('Duration must be a whole number of minutes between 1 and 300');
  }
  const start = Date.parse(data.startsAt);
  const end = Date.parse(data.endsAt);
  if (!start || !end) throw new Error('Choose a start and end time');
  if (end <= start) throw new Error('The end time must be after the start time');
  const examiner = userById(data.examinerId);
  if (!examiner || examiner.role !== 'examiner') throw new Error('Choose an examiner');
  if (!data.assignedTo?.length) throw new Error('Assign at least one student');
  if (!data.questions?.length) throw new Error('Add at least one question');
  data.questions.forEach((q, i) => {
    if (!q.text?.trim()) throw new Error(`Question ${i + 1} needs question text`);
    if (!(Number(q.maxMarks) > 0)) throw new Error(`Question ${i + 1} needs more than 0 marks`);
    const rubric = (q.rubric || []).filter((r) => r.text?.trim());
    if (rubric.length) {
      const sum = rubric.reduce((s, r) => s + Number(r.points || 0), 0);
      if (sum !== Number(q.maxMarks)) {
        throw new Error(`Question ${i + 1}: rubric points add up to ${sum}, but the question is worth ${q.maxMarks} marks`);
      }
    }
  });
}

export async function saveExam(adminId, data) {
  requireRole(adminId, 'admin');
  validateExam(data);
  const questions = data.questions.map((q) => ({
    id: q.id ?? uid('q'),
    title: q.title?.trim() ?? '',
    text: q.text.trim(),
    note: q.note?.trim() ?? '',
    maxMarks: Number(q.maxMarks),
    keywords: (q.keywords || []).filter(Boolean),
    rubric: (q.rubric || [])
      .filter((r) => r.text?.trim())
      .map((r) => ({ id: r.id ?? uid('r'), text: r.text.trim(), points: Number(r.points) })),
  }));

  const fields = {
    course: data.course.trim(),
    subject: data.subject?.trim() ?? '',
    title: data.title.trim(),
    startsAt: new Date(data.startsAt).toISOString(),
    endsAt: new Date(data.endsAt).toISOString(),
    durationMin: Number(data.durationMin),
    examinerId: data.examinerId,
    assignedTo: data.assignedTo,
    published: !!data.published,
    questions,
  };

  const db = getDb();
  if (data.id) {
    const exam = examById(data.id);
    Object.assign(exam, fields);
    logAudit(adminId, 'exam_update', exam.title);
    return reply(exam);
  }
  const exam = { id: uid('exam'), createdBy: adminId, ...fields };
  db.exams.push(exam);
  logAudit(adminId, 'exam_create', exam.title);
  return reply(exam);
}

export async function setExamPublished(adminId, examId, published) {
  requireRole(adminId, 'admin');
  const exam = examById(examId);
  exam.published = published;
  logAudit(adminId, 'exam_publish', `${exam.title} → ${published ? 'published' : 'unpublished'}`);
  return reply(exam);
}

export async function listUsers(adminId) {
  requireRole(adminId, 'admin');
  return reply(getDb().users);
}

export async function addUser(adminId, data) {
  requireRole(adminId, 'admin');
  const name = data.name?.trim();
  const email = data.email?.trim().toLowerCase();
  if (!name) throw new Error('Enter the full name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '')) throw new Error('Enter a valid email address');
  if (getDb().users.some((u) => u.email.toLowerCase() === email)) throw new Error('A user with this email already exists');
  if (!['student', 'examiner', 'admin'].includes(data.role)) throw new Error('Choose a role');
  if (data.role === 'student' && !data.studentId?.trim()) throw new Error('Enter the student ID');
  const user = { id: uid('u'), name, email, role: data.role, studentId: data.studentId?.trim() || undefined, active: true };
  getDb().users.push(user);
  logAudit(adminId, 'user_create', `${name} (${data.role})`);
  return reply(user);
}

export async function setUserActive(adminId, userId, active) {
  requireRole(adminId, 'admin');
  if (userId === adminId && !active) throw new Error('You cannot disable your own account');
  const user = userById(userId);
  if (!user) throw new Error('User not found');
  user.active = active;
  logAudit(adminId, active ? 'user_enable' : 'user_disable', user.name);
  return reply(user);
}

export async function listAudit(adminId) {
  requireRole(adminId, 'admin');
  return reply(
    [...getDb().audit]
      .reverse()
      .slice(0, 500)
      .map((a) => ({ ...a, userName: userName(a.userId), role: userById(a.userId)?.role ?? '' }))
  );
}

// Final marks and records export (proposal 3.4.3). Admin only, so identities are shown here.
export async function listRecords(adminId) {
  requireRole(adminId, 'admin');
  const db = getDb();
  return reply(
    db.submissions
      .filter((s) => s.status !== 'in_progress')
      .map((s) => {
        const exam = examById(s.examId);
        const student = userById(s.studentId);
        return {
          candidateCode: s.candidateCode,
          studentName: student?.name ?? '',
          studentId: student?.studentId ?? '',
          examTitle: exam.title,
          course: exam.course,
          submittedAt: s.submittedAt,
          status: s.status,
          awarded: awardedOf(s),
          possible: totalMarks(exam),
          perQuestion: exam.questions.map((q) => (s.marks[q.id] ?? '')),
        };
      })
  );
}
