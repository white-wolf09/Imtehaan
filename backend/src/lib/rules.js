// Business rules that do not need the database. The same rules run on the client for quick feedback,
// but the server is the one that decides.
import { badRequest } from './errors.js';

export const EXAM_KINDS = ['quiz', 'midterm', 'final'];
export const EXAM_TEMPLATES = ['descriptive', 'mcq'];
export const MCQ_OPTION_COUNT = 4;
export const MAX_ROWS_PER_IMPORT = 5000;

const fail = (message) => {
  throw badRequest(message);
};

// Throws a 400 error with the first problem found, in the same order the examiner fills the form
export function validateExam(data) {
  if (!data.title?.trim()) fail('Enter an exam title');
  if (!data.course?.trim()) fail('Enter a course code');
  if (!EXAM_KINDS.includes(data.kind)) fail('Choose Quiz or Midterm / Final');
  if (!EXAM_TEMPLATES.includes(data.template)) fail('Choose a template');
  const duration = Number(data.durationMin);
  if (!Number.isInteger(duration) || duration < 1 || duration > 300) {
    fail('Duration must be a whole number of minutes between 1 and 300');
  }
  const start = Date.parse(data.startsAt);
  const end = Date.parse(data.endsAt);
  if (!start || !end) fail('Choose a start and end time');
  if (end <= start) fail('The end time must be after the start time');
  if (!Array.isArray(data.questions) || data.questions.length === 0) fail('Add at least one question');
  if (data.sectionIds !== undefined && !Array.isArray(data.sectionIds)) fail('Sections must be a list');

  data.questions.forEach((q, i) => {
    const n = i + 1;
    if (!q.text?.trim()) fail(`Question ${n} needs question text`);
    if (q.maxMarks === '' || q.maxMarks === undefined || q.maxMarks === null) fail(`Enter the marks for question ${n}`);
    if (!(Number(q.maxMarks) > 0)) fail(`Question ${n} needs more than 0 marks`);
    if (data.template === 'mcq') {
      const options = q.options || [];
      if (options.length !== MCQ_OPTION_COUNT) fail(`Question ${n} needs ${MCQ_OPTION_COUNT} options`);
      if (options.some((o) => !o.text?.trim())) fail(`Question ${n}: fill in every option`);
      if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= MCQ_OPTION_COUNT) {
        fail(`Question ${n}: mark the correct option`);
      }
    }
    const rubric = (q.rubric || []).filter((r) => r.text?.trim());
    if (rubric.length) {
      const sum = rubric.reduce((s, r) => s + Number(r.points || 0), 0);
      if (sum !== Number(q.maxMarks)) {
        fail(`Question ${n}: rubric points add up to ${sum}, but the question is worth ${q.maxMarks} marks`);
      }
    }
  });
}

export const totalMarks = (questions) => questions.reduce((sum, q) => sum + Number(q.maxMarks), 0);
export const awardedOf = (marks) => Object.values(marks ?? {}).reduce((sum, m) => sum + m, 0);

// Turns the examiner's mark entry into the stored value. A rubric question takes the points of the ticked criteria.
export function markFromInput(question, { marks, rubricIds }) {
  if (question.rubric?.length) {
    const points = new Map(question.rubric.map((r) => [String(r._id), r.points]));
    const ids = Array.isArray(rubricIds) ? rubricIds.map(String) : [];
    if (!ids.every((id) => points.has(id))) fail('Unknown rubric item');
    return { value: ids.reduce((sum, id) => sum + points.get(id), 0), rubricIds: ids };
  }
  const value = Number(marks);
  if (marks === '' || marks === undefined || marks === null || Number.isNaN(value) || value < 0 || value > question.maxMarks) {
    fail(`Marks must be between 0 and ${question.maxMarks}`);
  }
  return { value, rubricIds: undefined };
}

// Writing a letter that is not one of the four options is never allowed
export function checkOptionIndex(question, optionIndex) {
  if (!question.options?.length) fail('This question has no options');
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= question.options.length) fail('Unknown option');
}

// Automatically marks MCQ questions from the student's saved choices.
// Existing marks are preserved so manual examiner adjustments are never overwritten.
export function autoMarkMcq(exam, sub) {
  const marks = { ...(sub?.marks ?? {}) };
  let changed = false;
  const questions = exam?.questions ?? [];
  for (const q of questions) {
    const isMcq = exam?.template === 'mcq' || (Array.isArray(q.options) && q.options.length > 0 && Number.isInteger(q.correctIndex));
    if (!isMcq) continue;
    const qId = String(q._id);
    if (marks[qId] !== undefined) continue;
    const chosen = sub?.choices?.[qId];
    marks[qId] = chosen === q.correctIndex ? Number(q.maxMarks) : 0;
    changed = true;
  }
  const allMarked = questions.length > 0 && questions.every((q) => marks[String(q._id)] !== undefined);
  return { marks, allMarked, changed };
}
