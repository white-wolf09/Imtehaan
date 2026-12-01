import { Exam } from '../models/Exam.js';
import { Section } from '../models/Section.js';
import { Enrollment } from '../models/Enrollment.js';
import { Submission } from '../models/Submission.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { audit } from '../services/audit.js';
import { hashPassword, defaultHashFor } from '../services/passwords.js';
import { importSections } from '../services/sections.js';
import { atomically } from '../services/transactions.js';
import { asyncHandler, badRequest, conflict, notFound } from '../lib/errors.js';
import { idOf, isObjectId } from '../lib/ids.js';
import { presentExam, presentUser, examSummary } from '../lib/presenters.js';
import { awardedOf, totalMarks } from '../lib/rules.js';

// Admin never creates or publishes exams. These routes only read and manage people, sections and the audit trail.

const countsByExam = async (examIds) => {
  const rows = await Submission.aggregate([
    { $match: { examId: { $in: examIds } } },
    { $group: { _id: { examId: '$examId', status: '$status' }, n: { $sum: 1 } } },
  ]);
  const map = new Map();
  for (const r of rows) {
    const key = String(r._id.examId);
    if (!map.has(key)) map.set(key, { started: 0, submitted: 0, marked: 0, final: 0 });
    const entry = map.get(key);
    if (r._id.status === 'in_progress') entry.started += r.n;
    if (r._id.status === 'submitted') entry.submitted += r.n;
    if (r._id.status === 'marked') entry.marked += r.n;
    if (r._id.status === 'final') entry.final += r.n;
  }
  return map;
};

export const stats = asyncHandler(async (req, res) => {
  const now = new Date();
  const [examsLive, examsTotal, scriptsAwaiting, scriptsMarked, students, examiners, recent] = await Promise.all([
    Exam.countDocuments({ startsAt: { $lte: now }, endsAt: { $gte: now } }),
    Exam.countDocuments(),
    Submission.countDocuments({ status: 'submitted' }),
    Submission.countDocuments({ status: 'marked' }),
    User.countDocuments({ role: 'student', active: { $ne: false } }),
    User.countDocuments({ role: 'examiner' }),
    AuditLog.find().sort({ at: -1 }).limit(6).populate('userId', 'name').lean(),
  ]);
  res.json({
    examsLive,
    examsTotal,
    scriptsAwaiting,
    scriptsMarked,
    students,
    examiners,
    recentAudit: recent.map((a) => ({
      id: idOf(a._id),
      action: a.action,
      details: a.details,
      at: a.at,
      userId: idOf(a.userId?._id ?? a.userId),
      userName: a.userId?.name ?? 'Unknown',
    })),
  });
});

// Monitoring: published exams and their live progress
export const listExams = asyncHandler(async (req, res) => {
  const exams = await Exam.find({ status: 'published' }).sort({ startsAt: -1 }).populate('examinerId', 'name').lean();
  const counts = await countsByExam(exams.map((e) => e._id));
  res.json(
    exams.map((e) => {
      const c = counts.get(String(e._id)) ?? { started: 0, submitted: 0, marked: 0 };
      return examSummary(e, {
        examinerName: e.examinerId?.name ?? 'Unknown',
        studentsAssigned: e.assignedStudents.length,
        scriptsStarted: c.started,
        scriptsSubmitted: c.submitted,
        scriptsMarked: c.marked,
      });
    })
  );
});

export const getExam = asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.examId)) throw badRequest('Invalid exam');
  const exam = await Exam.findById(req.params.examId).populate('examinerId', 'name').lean();
  if (!exam) throw notFound('Exam not found');
  const sections = await Section.find({ _id: { $in: exam.sectionIds } }).select('name').lean();
  const c = (await countsByExam([exam._id])).get(String(exam._id)) ?? { started: 0, submitted: 0, marked: 0 };
  res.json({
    ...examSummary(exam, { examinerName: exam.examinerId?.name ?? 'Unknown' }),
    questions: presentExam(exam).questions,
    sections: sections.map((s) => s.name),
    progress: { assigned: exam.assignedStudents.length, started: c.started, submitted: c.submitted, marked: c.marked },
  });
});

export const importSectionsFile = asyncHandler(async (req, res) => {
  const result = await importSections(req.user._id, req.body.rows);
  res.json(result);
});

export const listSections = asyncHandler(async (req, res) => {
  const sections = await Section.find().sort({ name: 1 }).lean();
  const enrolments = await Enrollment.find({ section: { $in: sections.map((s) => s._id) } })
    .populate('student', 'name studentId')
    .lean();
  const bySection = new Map();
  for (const e of enrolments) {
    if (!e.student) continue;
    const key = String(e.section);
    if (!bySection.has(key)) bySection.set(key, []);
    bySection.get(key).push({ id: idOf(e.student._id), name: e.student.name, studentId: e.student.studentId });
  }
  res.json(
    sections.map((s) => ({
      id: idOf(s._id),
      name: s.name,
      program: s.program,
      semester: s.semester,
      courses: s.courses,
      students: (bySection.get(String(s._id)) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
    }))
  );
});

export const listUsers = asyncHandler(async (req, res) => {
  const [users, enrolments, sections] = await Promise.all([
    User.find().sort({ role: 1, name: 1 }).lean(),
    Enrollment.find().lean(),
    Section.find().select('name').lean(),
  ]);
  const sectionName = new Map(sections.map((s) => [String(s._id), s.name]));
  const byStudent = new Map();
  for (const e of enrolments) {
    const key = String(e.student);
    if (!byStudent.has(key)) byStudent.set(key, []);
    byStudent.get(key).push(e.section);
  }
  res.json(
    users.map((u) => {
      const ids = byStudent.get(String(u._id)) ?? [];
      return {
        ...presentUser(u),
        sectionIds: ids.map(idOf),
        sectionNames: ids.map((id) => sectionName.get(String(id))).filter(Boolean),
      };
    })
  );
});

export const createUser = asyncHandler(async (req, res) => {
  const { name, email, role, studentId, sectionId, password } = req.body;
  const roll = role === 'student' ? studentId?.trim().toUpperCase() : undefined;
  let section = null;
  if (role === 'student') {
    if (!roll) throw badRequest('Enter the student ID');
    if (!sectionId) throw badRequest('Choose a section for the student');
    section = await Section.findById(sectionId).lean();
    if (!section) throw badRequest('That section does not exist');
    if (await User.exists({ studentId: roll })) throw conflict(`Roll number ${roll} already exists`);
  }

  const passwordHash = password ? await hashPassword(password) : await defaultHashFor(role);
  const user = await atomically(async (session) => {
    const [created] = await User.create(
      [{ role, name: name.trim(), email: email.trim().toLowerCase(), studentId: roll, passwordHash, mustChangePassword: !password, active: true }],
      { session }
    );
    if (section) await Enrollment.create([{ section: section._id, student: created._id }], { session });
    await audit(req.user._id, 'user_create', `${name.trim()} (${role})${section ? ` in ${section.name}` : ''}`, session);
    return created;
  });
  res.status(201).json(presentUser(user));
});

// Moves a student into exactly one section (removes older memberships)
export const moveStudent = asyncHandler(async (req, res) => {
  const { sectionId } = req.body;
  if (!isObjectId(req.params.userId) || !isObjectId(sectionId)) throw badRequest('Invalid id');
  const student = await User.findOne({ _id: req.params.userId, role: 'student' }).lean();
  if (!student) throw notFound('Student not found');
  const section = await Section.findById(sectionId).lean();
  if (!section) throw badRequest('That section does not exist');

  await atomically(async (session) => {
    await Enrollment.deleteMany({ student: student._id }, { session });
    await Enrollment.create([{ section: section._id, student: student._id }], { session });
    await audit(req.user._id, 'student_section_change', `${student.name} moved to ${section.name}`, session);
  });
  res.json({ studentId: idOf(student._id), section: section.name });
});

export const setActive = asyncHandler(async (req, res) => {
  const { active } = req.body;
  if (!isObjectId(req.params.userId)) throw badRequest('Invalid user');
  if (String(req.params.userId) === String(req.user._id) && !active) throw badRequest('You cannot disable your own account');
  const user = await User.findByIdAndUpdate(req.params.userId, { $set: { active } }, { new: true }).lean();
  if (!user) throw notFound('User not found');
  await audit(req.user._id, active ? 'user_enable' : 'user_disable', user.name);
  res.json(presentUser(user));
});

export const auditTrail = asyncHandler(async (req, res) => {
  const rows = await AuditLog.find().sort({ at: -1 }).limit(500).populate('userId', 'name role').lean();
  res.json(
    rows.map((a) => ({
      id: idOf(a._id),
      action: a.action,
      details: a.details,
      at: a.at,
      userId: idOf(a.userId?._id ?? a.userId),
      userName: a.userId?.name ?? 'Unknown',
      role: a.userId?.role ?? '',
    }))
  );
});

// Final marks export. Admin sees identities here, as the proposal requires.
export const records = asyncHandler(async (req, res) => {
  const subs = await Submission.find({ status: { $ne: 'in_progress' } })
    .select('examId studentId candidateCode status submittedAt marks')
    .sort({ submittedAt: -1 })
    .lean();
  const [exams, people] = await Promise.all([
    Exam.find({ _id: { $in: [...new Set(subs.map((s) => String(s.examId)))] } }).select('title course questions').lean(),
    User.find({ _id: { $in: [...new Set(subs.map((s) => String(s.studentId)))] } }).select('name studentId').lean(),
  ]);
  const examById = new Map(exams.map((e) => [String(e._id), e]));
  const personById = new Map(people.map((u) => [String(u._id), u]));

  res.json(
    subs.map((s) => {
      const exam = examById.get(String(s.examId));
      const person = personById.get(String(s.studentId));
      return {
        candidateCode: s.candidateCode,
        studentName: person?.name ?? '',
        studentId: person?.studentId ?? '',
        examTitle: exam.title,
        course: exam.course,
        submittedAt: s.submittedAt,
        status: s.status,
        awarded: awardedOf(s.marks),
        possible: totalMarks(exam.questions),
        perQuestion: exam.questions.map((q) => s.marks?.[String(q._id)] ?? ''),
      };
    })
  );
});
