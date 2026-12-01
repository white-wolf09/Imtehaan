// Client for the INKORA API. Same function names and arguments as the mock version, so pages did not change.
// The user id arguments are kept for compatibility; the server reads the user from the sign-in token.
import { request } from './http.js';

export const EXAM_KINDS = ['quiz', 'midterm', 'final'];
export const EXAM_TEMPLATES = ['descriptive', 'mcq'];
export const MCQ_OPTION_COUNT = 4;

// ---- Student ----
export const listStudentExams = () => request('GET', '/student/exams');
export const getExamForStudent = (_s, examId) => request('GET', `/student/exams/${examId}`);
export const startOrResumeExam = (_s, examId) => request('POST', `/student/exams/${examId}/start`);
export const saveAnswer = (_s, subId, questionId, pages) => request('PUT', `/student/submissions/${subId}/answers/${questionId}`, { pages });
export const saveMcqChoice = (_s, subId, questionId, optionIndex) => request('PUT', `/student/submissions/${subId}/choices/${questionId}`, { optionIndex });
export const toggleQuestionDone = (_s, subId, questionId) => request('POST', `/student/submissions/${subId}/questions/${questionId}/toggle`);
export const submitExam = (_s, subId) => request('POST', `/student/submissions/${subId}/submit`);
export const getReceipt = (_s, subId) => request('GET', `/student/submissions/${subId}/receipt`);
export const getStudentResult = (_s, subId) => request('GET', `/student/submissions/${subId}/result`);

// ---- Examiner: scripts and marking ----
export const listScriptsForExaminer = () => request('GET', '/examiner/scripts');
export const getScriptForExaminer = (_e, subId) => request('GET', `/examiner/scripts/${subId}`);
export const saveMarks = (_e, subId, questionId, body) => request('PUT', `/examiner/scripts/${subId}/marks/${questionId}`, body);
export const finalSubmitScript = (_e, subId, overallFeedback) => request('POST', `/examiner/scripts/${subId}/final`, { overallFeedback });
export const nextUnmarkedScript = (_e, afterId) => request('GET', `/examiner/scripts/next${afterId ? `?after=${afterId}` : ''}`);
export const setAiDecision = (_e, subId, questionId, concept, decision) =>
  request('PUT', `/examiner/scripts/${subId}/ai/${questionId}/${encodeURIComponent(concept)}`, decision);
export const getExaminerDashboard = () => request('GET', '/examiner/dashboard');

// ---- Examiner: exams, courses, sections ----
export const listExaminerExams = () => request('GET', '/examiner/exams');
export const getExaminerExam = (_e, examId) => request('GET', `/examiner/exams/${examId}`);
export const saveExamDraft = (_e, data) => (data.id ? request('PUT', `/examiner/exams/${data.id}`, data) : request('POST', '/examiner/exams', data));
export const publishExam = (_e, examId) => request('POST', `/examiner/exams/${examId}/publish`);
export const generateExamQuestions = ({ kind, template, topic, count, file }) => {
  const body = new FormData();
  body.append('kind', kind);
  body.append('template', template);
  body.append('count', String(count));
  if (topic?.trim()) body.append('topic', topic.trim());
  if (file) body.append('file', file);
  return request('POST', '/examiner/exams/generate', body);
};
export const listCoursesForExaminer = () => request('GET', '/examiner/courses');
export const listSectionsForCourse = (_e, course) => request('GET', `/examiner/sections${course ? `?course=${encodeURIComponent(course)}` : ''}`);
export const listStudentsForExaminer = () => request('GET', '/examiner/students');

// ---- Admin: monitoring, sections, people, audit ----
export const dashboardStats = () => request('GET', '/admin/stats');
export const listExamsAdmin = () => request('GET', '/admin/exams');
export const getExamAdmin = (_a, examId) => request('GET', `/admin/exams/${examId}`);
// The page sends the parsed file; only its raw rows go to the server, which checks them again
export const importSections = (_a, parsed) => request('POST', '/admin/sections/import', { rows: parsed.rows });
export const listSectionsAdmin = () => request('GET', '/admin/sections');
export const listUsers = () => request('GET', '/admin/users');
export const addUser = (_a, data) => request('POST', '/admin/users', data);
export const setStudentSection = (_a, userId, sectionId) => request('PUT', `/admin/users/${userId}/section`, { sectionId });
export const setUserActive = (_a, userId, active) => request('PATCH', `/admin/users/${userId}`, { active });
export const listAudit = () => request('GET', '/admin/audit');
export const listRecords = () => request('GET', '/admin/records');
