import { Exam } from '../models/Exam.js';
import { Section } from '../models/Section.js';
import { Enrollment } from '../models/Enrollment.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { audit } from '../services/audit.js';
import { examOwnedBy, submissionOwnedBy, requireId } from '../services/access.js';
import { asyncHandler, badRequest, conflict, notFound } from '../lib/errors.js';
import { auditRef, idOf, isObjectId, newId } from '../lib/ids.js';
import { presentExam, presentSubmission, examSummary } from '../lib/presenters.js';
import { validateExam, markFromInput, totalMarks, awardedOf, autoMarkMcq } from '../lib/rules.js';
import { generateExamQuestions } from '../services/aiQuestions.js';

const REVEALED = ['marked', 'final']; // the roll number is shown only after the script is fully marked

// ---------- Exams ----------

// Builds one question for the database. Keeps the ids the client already has, so drafts keep stable ids.
function buildQuestion(q, template) {
  const doc = {
    _id: isObjectId(q.id) ? q.id : newId(),
    title: (q.title ?? '').trim(),
    text: q.text.trim(),
    note: (q.note ?? '').trim(),
    maxMarks: Number(q.maxMarks),
    keywords: (q.keywords ?? []).filter(Boolean),
    rubric: (q.rubric ?? [])
      .filter((r) => r.text?.trim())
      .map((r) => ({ _id: isObjectId(r.id) ? r.id : newId(), text: r.text.trim(), points: Number(r.points) })),
  };
  if (template === 'mcq') {
    doc.options = q.options.map((o) => ({ _id: isObjectId(o.id) ? o.id : newId(), text: o.text.trim() }));
    doc.correctIndex = q.correctIndex;
  }
  return doc;
}

export const listExams = asyncHandler(async (req, res) => {
  const exams = await Exam.find({ examinerId: req.user._id }).sort({ createdAt: -1 }).lean();
  const allSectionIds = [...new Set(exams.flatMap((e) => (e.sectionIds ?? []).map(String)))];
  const [counts, sections] = await Promise.all([
    Submission.aggregate([
      { $match: { examId: { $in: exams.map((e) => e._id) }, status: { $ne: 'in_progress' } } },
      { $group: { _id: '$examId', n: { $sum: 1 } } },
    ]),
    allSectionIds.length ? Section.find({ _id: { $in: allSectionIds } }).select('name').lean() : [],
  ]);
  const byExam = new Map(counts.map((c) => [String(c._id), c.n]));
  const sectionById = new Map(sections.map((s) => [String(s._id), { id: idOf(s._id), name: s.name }]));
  res.json(
    exams.map((e) =>
      examSummary(e, {
        scriptCount: byExam.get(String(e._id)) ?? 0,
        sections: (e.sectionIds ?? []).map((id) => sectionById.get(String(id))).filter(Boolean),
      })
    )
  );
});

export const getExam = asyncHandler(async (req, res) => {
  const exam = await examOwnedBy(req.params.examId, req.user._id);
  res.json(presentExam(exam));
});

// Create (no id) or update a draft (with id). Published exams are locked.
export const saveDraft = asyncHandler(async (req, res) => {
  const body = { ...req.body, id: req.params.examId ?? req.body.id };

  // Lock check comes before validation, so a published exam always reports "locked"
  let existing = null;
  if (body.id) {
    existing = await examOwnedBy(body.id, req.user._id);
    if (existing.status !== 'draft') throw conflict('This exam is already published and cannot be edited');
  }
  validateExam(body);

  const sectionIds = [...new Set(body.sectionIds ?? [])];
  if (sectionIds.some((id) => !isObjectId(id))) throw badRequest('One of the selected sections is not valid');
  if (sectionIds.length) {
    const found = await Section.countDocuments({ _id: { $in: sectionIds } });
    if (found !== sectionIds.length) throw badRequest('One of the selected sections does not exist');
  }
  // Draft preview of the students; the real snapshot is taken again when the exam is published
  const assignedStudents = sectionIds.length ? await Enrollment.distinct('student', { section: { $in: sectionIds } }) : [];

  const fields = {
    kind: body.kind,
    template: body.template,
    course: body.course.trim().toUpperCase(),
    subject: (body.subject ?? '').trim(),
    title: body.title.trim(),
    startsAt: new Date(body.startsAt),
    endsAt: new Date(body.endsAt),
    durationMin: Number(body.durationMin),
    sectionIds,
    assignedStudents,
    questions: body.questions.map((q) => buildQuestion(q, body.template)),
  };

  let saved;
  if (existing) {
    saved = await Exam.findByIdAndUpdate(existing._id, { $set: fields }, { new: true, runValidators: true }).lean();
    await audit(req.user._id, 'exam_update', `${fields.title} (${fields.kind}, ${fields.template})`);
  } else {
    saved = (await Exam.create({ ...fields, examinerId: req.user._id, status: 'draft' })).toObject();
    await audit(req.user._id, 'exam_create', `${fields.title} (${fields.kind}, ${fields.template})`);
  }
  res.json(presentExam(saved));
});

// Publish: the students are fixed now, from the sections' current enrollments
export const publish = asyncHandler(async (req, res) => {
  const exam = await examOwnedBy(req.params.examId, req.user._id);
  if (exam.status !== 'draft') throw conflict('This exam is already published');
  if (!exam.sectionIds?.length) throw badRequest('Choose at least one section before publishing');

  const students = await Enrollment.distinct('student', { section: { $in: exam.sectionIds } });
  if (students.length === 0) throw badRequest('The selected sections have no students yet');

  const updated = await Exam.findOneAndUpdate(
    { _id: exam._id, status: 'draft' },
    { $set: { status: 'published', assignedStudents: students, publishedAt: new Date() } },
    { new: true }
  ).lean();
  if (!updated) throw conflict('This exam is already published');
  await audit(req.user._id, 'exam_publish', exam.title);
  res.json(presentExam(updated));
});

export const generateQuestions = asyncHandler(async (req, res) => {
  const { kind, template, topic, count } = req.body ?? {};
  const questions = await generateExamQuestions({
    kind,
    template,
    topic,
    count,
    file: req.file,
  });
  await audit(req.user._id, 'exam_ai_generate', `${kind ?? ''} ${template ?? ''} x${questions.length}`);
  res.json({ questions });
});

export const courses = asyncHandler(async (req, res) => {
  const list = await Section.distinct('courses');
  res.json(list.sort());
});

// All sections, or only those that take ?course=
export const sectionsForCourse = asyncHandler(async (req, res) => {
  const filter = req.query.course ? { courses: String(req.query.course).toUpperCase() } : {};
  const sections = await Section.find(filter).sort({ name: 1 }).lean();
  const counts = await Enrollment.aggregate([
    { $match: { section: { $in: sections.map((s) => s._id) } } },
    { $group: { _id: '$section', n: { $sum: 1 } } },
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json(
    sections.map((s) => ({
      id: idOf(s._id),
      name: s.name,
      program: s.program,
      semester: s.semester,
      courses: s.courses,
      studentCount: byId.get(String(s._id)) ?? 0,
    }))
  );
});

export const students = asyncHandler(async (req, res) => {
  const list = await User.find({ role: 'student', active: { $ne: false } }).select('name studentId').sort({ name: 1 }).lean();
  res.json(list.map((u) => ({ id: idOf(u._id), name: u.name, studentId: u.studentId })));
});

// ---------- Scripts ----------

async function syncMcqAutoMarks(sub, exam) {
  if (sub.status !== 'submitted') return;
  const { marks, allMarked, changed } = autoMarkMcq(exam, sub);
  if (!changed && !(allMarked && sub.status === 'submitted')) return;
  const nextStatus = allMarked ? 'marked' : sub.status;
  await Submission.updateOne({ _id: sub._id, status: 'submitted' }, { $set: { marks, status: nextStatus } });
  sub.marks = marks;
  sub.status = nextStatus;
}

async function buildScriptRows(examinerId, { examId, sectionId } = {}) {
  const examQuery = { examinerId };
  if (examId) examQuery._id = requireId(examId, 'exam');
  if (sectionId) requireId(sectionId, 'section');

  const exams = await Exam.find(examQuery).select('title course kind template sectionIds questions').lean();
  const examById = new Map(exams.map((e) => [String(e._id), e]));
  if (examById.size === 0) return [];

  const subs = await Submission.find({ examId: { $in: [...examById.keys()] }, status: { $ne: 'in_progress' } })
    .select('examId candidateCode studentId status submittedAt markingStartedAt finalizedAt auditRef marks choices aiReview')
    .lean();

  await Promise.all(subs.map((s) => syncMcqAutoMarks(s, examById.get(String(s.examId)))));

  const studentIds = [...new Set(subs.map((s) => s.studentId))];
  const revealedIds = subs.filter((s) => REVEALED.includes(s.status)).map((s) => s.studentId);

  const [peopleList, enrollments] = await Promise.all([
    revealedIds.length ? User.find({ _id: { $in: revealedIds } }).select('name studentId').lean() : [],
    studentIds.length ? Enrollment.find({ student: { $in: studentIds } }).select('student section').lean() : [],
  ]);

  const people = new Map(peopleList.map((u) => [String(u._id), u]));
  const studentSectionIds = new Map();
  for (const en of enrollments) {
    const key = String(en.student);
    if (!studentSectionIds.has(key)) studentSectionIds.set(key, []);
    studentSectionIds.get(key).push(String(en.section));
  }

  const allSectionIds = new Set(exams.flatMap((e) => (e.sectionIds ?? []).map(String)));
  for (const ids of studentSectionIds.values()) ids.forEach((id) => allSectionIds.add(id));
  const sectionDocs = allSectionIds.size
    ? await Section.find({ _id: { $in: [...allSectionIds] } }).select('name').lean()
    : [];
  const sectionById = new Map(sectionDocs.map((sec) => [String(sec._id), { id: idOf(sec._id), name: sec.name }]));

  const rows = subs.map((s) => {
    const exam = examById.get(String(s.examId));
    const examSecIds = new Set((exam.sectionIds ?? []).map(String));
    const enrolled = studentSectionIds.get(String(s.studentId)) ?? [];
    const matched = enrolled.filter((id) => examSecIds.has(id));
    const resolvedIds = matched.length ? matched : enrolled.length ? enrolled : [...examSecIds];
    const sections = resolvedIds.map((id) => sectionById.get(id)).filter(Boolean);

    const marked = Object.keys(s.marks ?? {}).length;
    const person = REVEALED.includes(s.status) ? people.get(String(s.studentId)) : null;
    return {
      id: idOf(s._id),
      candidateCode: s.candidateCode,
      rollId: person?.studentId ?? null,
      studentName: person?.name ?? null,
      examId: idOf(exam._id),
      examTitle: exam.title,
      course: exam.course,
      kind: exam.kind,
      template: exam.template,
      sections,
      sectionIds: sections.map((sec) => sec.id),
      sectionNames: sections.map((sec) => sec.name),
      submittedAt: s.submittedAt,
      status: s.status,
      markingStatus: REVEALED.includes(s.status) ? 'marked' : marked ? 'in_progress' : 'not_started',
      aiStatus: Object.keys(s.aiReview ?? {}).length ? 'ready' : 'unavailable',
      markingStartedAt: s.markingStartedAt ?? null,
      finalizedAt: s.finalizedAt ?? null,
      auditRef: s.auditRef ?? null,
      markedCount: marked,
      questionCount: exam.questions.length,
      awarded: awardedOf(s.marks),
      possible: totalMarks(exam.questions),
    };
  });

  const filtered = sectionId ? rows.filter((r) => r.sectionIds.includes(String(sectionId))) : rows;
  // Default order: exam title, then candidate code
  filtered.sort((a, b) => a.examTitle.localeCompare(b.examTitle) || a.candidateCode.localeCompare(b.candidateCode));
  return filtered;
}

export const listScripts = asyncHandler(async (req, res) => {
  const rows = await buildScriptRows(req.user._id, {
    examId: req.query.examId,
    sectionId: req.query.sectionId,
  });
  res.json(rows);
});

export const exportResults = asyncHandler(async (req, res) => {
  const rows = await buildScriptRows(req.user._id, {
    examId: req.query.examId,
    sectionId: req.query.sectionId,
  });
  const statusFilter = req.query.status ? String(req.query.status) : null;
  const matched = statusFilter && statusFilter !== 'all' ? rows.filter((r) => r.status === statusFilter) : rows;

  if (req.query.format === 'csv') {
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      'Candidate code',
      'Student name',
      'Roll number',
      'Section',
      'Course',
      'Exam',
      'Type',
      'Template',
      'Submitted',
      'Status',
      'Awarded marks',
      'Total marks',
      'Percentage',
    ];
    const body = matched.map((r) => {
      const done = REVEALED.includes(r.status);
      const pct = done && r.possible ? `${Math.round((r.awarded / r.possible) * 100)}%` : '';
      return [
        r.candidateCode,
        done ? r.studentName ?? '' : 'Hidden (unmarked)',
        done ? r.rollId ?? '' : 'Hidden (unmarked)',
        r.sectionNames.join('; '),
        r.course,
        r.examTitle,
        r.kind,
        r.template,
        r.submittedAt ? new Date(r.submittedAt).toISOString() : '',
        r.status,
        done ? r.awarded : '',
        r.possible,
        pct,
      ];
    });
    const csv = [header, ...body].map((row) => row.map(escape).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="exam-results.csv"');
    return res.send(csv);
  }

  return res.json(matched);
});

// Opening a script records when marking started (once). The identity is shown only after marking.
export const getScript = asyncHandler(async (req, res) => {
  const { sub, exam } = await submissionOwnedBy(req.params.subId, req.user._id);
  if (sub.status === 'in_progress') throw badRequest('This script has not been submitted yet');

  await syncMcqAutoMarks(sub, exam);

  if (!sub.markingStartedAt && sub.status !== 'final') {
    const now = new Date();
    await Submission.updateOne({ _id: sub._id, markingStartedAt: null }, { $set: { markingStartedAt: now } });
    sub.markingStartedAt = now;
  }
  await audit(req.user._id, 'examiner_access', `${sub.candidateCode} · ${exam.title}`);

  const person = REVEALED.includes(sub.status) ? await User.findById(sub.studentId).select('name studentId').lean() : null;
  res.json({
    submission: presentSubmission(sub),
    exam: presentExam(exam, { withAssigned: false }),
    candidateCode: sub.candidateCode,
    rollId: person?.studentId ?? null,
    studentName: person?.name ?? null,
  });
});

export const saveMark = asyncHandler(async (req, res) => {
  const { sub, exam } = await submissionOwnedBy(req.params.subId, req.user._id);
  if (sub.status === 'final') throw conflict('This script is final and locked');
  if (sub.status === 'in_progress') throw badRequest('This script has not been submitted yet');

  const questionId = requireId(req.params.questionId, 'question');
  const question = exam.questions.find((q) => String(q._id) === questionId);
  if (!question) throw notFound('Question not found');

  const { value, rubricIds } = markFromInput(question, req.body);
  const set = {
    [`marks.${questionId}`]: value,
    [`feedback.${questionId}`]: String(req.body.feedback ?? '').slice(0, 2000),
  };
  if (rubricIds) set[`rubric.${questionId}`] = rubricIds;
  await Submission.updateOne({ _id: sub._id, status: { $ne: 'final' } }, { $set: set });

  // Status follows the marks: all questions marked means "marked", otherwise "submitted"
  const fresh = await Submission.findById(sub._id).select('marks').lean();
  const complete = exam.questions.every((q) => fresh.marks?.[String(q._id)] !== undefined);
  const updated = await Submission.findOneAndUpdate(
    { _id: sub._id, status: { $in: ['submitted', 'marked'] } },
    { $set: { status: complete ? 'marked' : 'submitted' } },
    { new: true }
  ).lean();

  await audit(req.user._id, 'marks_entry', `${sub.candidateCode} · ${question.title || question.text.slice(0, 30)} = ${value}/${question.maxMarks}`);
  res.json(presentSubmission(updated ?? fresh));
});

// Final submission: only from "marked", and only once. Locks the script and records the audit reference.
export const finalSubmit = asyncHandler(async (req, res) => {
  const { sub, exam } = await submissionOwnedBy(req.params.subId, req.user._id);
  if (sub.status === 'final') throw conflict('This script is already final');
  if (sub.status !== 'marked') throw badRequest('Mark every question before final submission');

  const finalizedAt = new Date();
  const ref = auditRef();
  const updated = await Submission.findOneAndUpdate(
    { _id: sub._id, status: 'marked' },
    {
      $set: {
        status: 'final',
        finalizedAt,
        auditRef: ref,
        overallFeedback: String(req.body.overallFeedback ?? '').slice(0, 4000),
      },
    },
    { new: true }
  ).lean();
  if (!updated) throw conflict('This script changed while you were submitting. Reload and try again.');

  await audit(req.user._id, 'script_final', `${sub.candidateCode} · ${exam.title} · ${ref}`);
  res.json({
    auditRef: ref,
    finalizedAt: finalizedAt.toISOString(),
    awarded: awardedOf(updated.marks),
    possible: totalMarks(exam.questions),
  });
});

// Next script that still needs marks, in the same order as the queue
export const nextUnmarked = asyncHandler(async (req, res) => {
  const exams = await Exam.find({ examinerId: req.user._id }).select('title').lean();
  if (exams.length === 0) return res.json(null);
  const titleOf = new Map(exams.map((e) => [String(e._id), e.title]));

  const query = { examId: { $in: [...titleOf.keys()] }, status: 'submitted' };
  if (isObjectId(req.query.after)) query._id = { $ne: req.query.after };
  const waiting = await Submission.find(query).select('examId candidateCode').lean();
  waiting.sort((a, b) => titleOf.get(String(a.examId)).localeCompare(titleOf.get(String(b.examId))) || a.candidateCode.localeCompare(b.candidateCode));
  res.json(waiting[0] ? idOf(waiting[0]._id) : null);
});

// Examiner's dashboard: all numbers from aggregations, no loops over the data
export const dashboard = asyncHandler(async (req, res) => {
  const exams = await Exam.find({ examinerId: req.user._id }).select('title course endsAt status template questions').lean();
  const ids = exams.map((e) => e._id);
  const examById = new Map(exams.map((e) => [String(e._id), e]));

  const mcqIds = exams.filter((e) => e.template === 'mcq').map((e) => e._id);
  if (mcqIds.length) {
    const legacyMcqs = await Submission.find({ examId: { $in: mcqIds }, status: 'submitted' })
      .select('examId status marks choices')
      .lean();
    if (legacyMcqs.length) {
      await Promise.all(legacyMcqs.map((s) => syncMcqAutoMarks(s, examById.get(String(s.examId)))));
    }
  }

  const [counts, inProgress, avg, resume] = await Promise.all([
    Submission.aggregate([
      { $match: { examId: { $in: ids }, status: { $ne: 'in_progress' } } },
      { $group: { _id: { examId: '$examId', status: '$status' }, n: { $sum: 1 } } },
    ]),
    Submission.countDocuments({ examId: { $in: ids }, status: { $in: ['submitted', 'marked'] }, markingStartedAt: { $ne: null } }),
    Submission.aggregate([
      { $match: { examId: { $in: ids }, status: 'final', markingStartedAt: { $ne: null }, finalizedAt: { $ne: null } } },
      { $group: { _id: null, avgMs: { $avg: { $subtract: ['$finalizedAt', '$markingStartedAt'] } } } },
    ]),
    Submission.findOne({ examId: { $in: ids }, status: { $in: ['submitted', 'marked'] }, markingStartedAt: { $ne: null } })
      .sort({ markingStartedAt: -1 })
      .select('examId candidateCode marks')
      .lean(),
  ]);

  const perExam = new Map(exams.map((e) => [String(e._id), { scripts: 0, marked: 0 }]));
  let total = 0;
  let finals = 0;
  let open = 0;
  for (const c of counts) {
    const row = perExam.get(String(c._id.examId));
    total += c.n;
    row.scripts += c.n;
    if (c._id.status === 'marked' || c._id.status === 'final') row.marked += c.n;
    if (c._id.status === 'final') finals += c.n;
    else open += c.n;
  }

  const resumeExam = resume ? examById.get(String(resume.examId)) : null;
  res.json({
    scriptsToMark: open,
    inProgress,
    completed: finals,
    completedPercent: total ? Math.round((finals / total) * 100) : 0,
    averageMs: avg[0] ? Math.round(avg[0].avgMs) : null,
    exams: exams
      .filter((e) => e.status === 'published')
      .map((e) => ({ id: idOf(e._id), title: e.title, course: e.course, endsAt: e.endsAt, ...perExam.get(String(e._id)) })),
    resume: resume
      ? {
          id: idOf(resume._id),
          candidateCode: resume.candidateCode,
          examTitle: resumeExam.title,
          markedCount: Object.keys(resume.marks ?? {}).length,
          questionCount: resumeExam.questions.length,
        }
      : null,
  });
});

// Examiner accepts, edits or ignores one AI suggestion. The decision is stored apart from the marks.
export const aiDecision = asyncHandler(async (req, res) => {
  const { sub } = await submissionOwnedBy(req.params.subId, req.user._id);
  const { questionId, concept } = req.params;
  if (!/^[^.$]{1,100}$/.test(concept)) throw badRequest('Invalid concept');
  const review = sub.aiReview?.[questionId];
  if (!review) throw notFound('No AI output for this question');
  const { state, note } = req.body;
  if (!['accepted', 'edited', 'ignored'].includes(state)) throw badRequest('Unknown decision');

  await Submission.updateOne(
    { _id: sub._id },
    { $set: { [`aiReview.${questionId}.decisions.${concept}`]: { state, note: String(note ?? '').slice(0, 300) } } }
  );
  const fresh = await Submission.findById(sub._id).select('aiReview').lean();
  res.json(fresh.aiReview[questionId]);
});

