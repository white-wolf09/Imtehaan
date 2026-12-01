// Local stand-in for the MongoDB database (see proposal section 3.4).
// Data lives in localStorage. Replace the examApi.js functions with fetch()
// calls to the Express API when the backend exists.

const STORAGE_KEY = 'inkora_mock_db_v3';
const HOUR = 3600000;
const DAY = 24 * HOUR;

// Deterministic pseudo-random numbers so demo scripts look the same each time
function rng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Synthetic pen strokes: wavy lines standing in for handwriting in demo data
function sampleSheet(seed, lines) {
  const r = rng(seed);
  const strokes = [];
  for (let l = 0; l < lines; l++) {
    const y0 = 150 + l * 110;
    const x0 = 80 + r() * 30;
    const len = 560 + r() * 220;
    const points = [];
    for (let x = x0; x <= x0 + len; x += 5) {
      const wave = Math.sin((x - x0) / 22 + l * 0.7) * 16 + Math.sin((x - x0) / 7) * 4;
      points.push({
        x: Math.round(x),
        y: Math.round(y0 + wave + (r() - 0.5) * 3),
        p: Math.round((0.35 + r() * 0.55) * 100) / 100,
        t: 0,
      });
    }
    strokes.push({ tool: 'pen', color: '#1d2330', size: 1, points });
  }
  return strokes;
}

function makeAnswers(questions, seed, pages = 1) {
  const answers = {};
  questions.forEach((q, i) => {
    answers[q.id] = Array.from({ length: pages }, (_, p) => sampleSheet(seed * 31 + i * 7 + p * 3 + 11, 3));
  });
  return answers;
}

// Demo AI output. Labelled as demo data in the UI; not produced by a real recogniser.
function aiReview(text, confidence, relevance, found, missing) {
  const low = confidence < 0.6;
  return {
    status: low ? 'low_confidence' : 'ready',
    confidence,
    recognisedText: low ? '' : text,
    relevance,
    found,
    missing,
    decisions: {},
  };
}

function makeSub({ id, examId, studentId, candidateCode, status, startedAt, submittedAt, answers, doneQuestions = [], marks = {}, rubric = {}, feedback = {}, aiReviews = {} }) {
  return {
    id, examId, studentId, candidateCode, status, startedAt, submittedAt,
    lastSavedAt: submittedAt || startedAt,
    answers, doneQuestions, marks, rubric, feedback, aiReview: aiReviews,
  };
}

function makeSeed() {
  const now = Date.now();

  const users = [
    { id: 'u-examiner', role: 'examiner', name: 'Dr Waqar Mehmood', email: 'examiner@inkora.test', title: 'Professor', dept: 'RSCI', active: true },
    { id: 'u-admin', role: 'admin', name: 'Muhammad Shawal', email: 'admin@inkora.test', studentId: '57074', dept: 'RSCI', active: true },
    { id: 'u-faheem', role: 'student', name: 'Faheem Ud Din Zia', email: 'student@inkora.test', studentId: '58063', programme: 'BS Software Engineering', active: true },
    { id: 'u-hira', role: 'student', name: 'Hira Fatima', email: 'hira.fatima@inkora.test', studentId: '60112', programme: 'BS Software Engineering', active: true },
    { id: 'u-ali', role: 'student', name: 'Ali Raza', email: 'ali.raza@inkora.test', studentId: '60245', programme: 'BS Software Engineering', active: true },
    { id: 'u-sana', role: 'student', name: 'Sana Iqbal', email: 'sana.iqbal@inkora.test', studentId: '60301', programme: 'BS Software Engineering', active: true },
  ];

  const students = ['u-faheem', 'u-hira', 'u-ali', 'u-sana'];

  const dsa = {
    id: 'exam-dsa-midterm',
    course: 'CS-214',
    subject: 'Data Structures & Algorithms',
    title: 'Data Structures: Midterm',
    startsAt: new Date(now - HOUR / 2).toISOString(),
    endsAt: new Date(now + DAY).toISOString(),
    durationMin: 90,
    published: true,
    examinerId: 'u-examiner',
    assignedTo: students,
    createdBy: 'u-admin',
    questions: [
      {
        id: 'dsa-q1', title: 'Hash table collisions', maxMarks: 10,
        text: 'Explain how a hash table handles collisions. Compare separate chaining with open addressing.',
        note: 'Write your answer by hand. Diagrams are welcome.',
        keywords: ['separate chaining', 'open addressing', 'linear probing', 'load factor'],
        rubric: [
          { id: 'dsa-q1-r1', text: 'Describes separate chaining (a linked list per bucket)', points: 4 },
          { id: 'dsa-q1-r2', text: 'Describes open addressing and probing', points: 4 },
          { id: 'dsa-q1-r3', text: 'Explains load factor and its effect on performance', points: 2 },
        ],
      },
      {
        id: 'dsa-q2', title: 'Binary search tree', maxMarks: 10,
        text: 'Insert 50, 30, 70, 20 and 40 into an empty binary search tree. Draw the final tree and state its height.',
        keywords: ['root 50', 'left subtree', 'right subtree', 'height 3'],
        rubric: [
          { id: 'dsa-q2-r1', text: 'Correct tree structure', points: 6 },
          { id: 'dsa-q2-r2', text: 'Correct height stated', points: 2 },
          { id: 'dsa-q2-r3', text: 'Shows the insertion steps', points: 2 },
        ],
      },
      {
        id: 'dsa-q3', title: 'Quicksort complexity', maxMarks: 10,
        text: 'State the best, average and worst-case time complexity of quicksort and justify the worst case.',
        keywords: ['O(n log n)', 'O(n²)', 'pivot'],
        rubric: [
          { id: 'dsa-q3-r1', text: 'Best and average case O(n log n)', points: 4 },
          { id: 'dsa-q3-r2', text: 'Worst case O(n²) stated', points: 3 },
          { id: 'dsa-q3-r3', text: 'Justifies the worst case with pivot choice', points: 3 },
        ],
      },
    ],
  };

  const srs = {
    id: 'exam-srs-quiz',
    course: 'SE-305',
    subject: 'Software Requirements Engineering',
    title: 'Requirements Engineering: Unit Quiz',
    startsAt: new Date(now + 2 * DAY).toISOString(),
    endsAt: new Date(now + 2 * DAY + HOUR).toISOString(),
    durationMin: 60,
    published: true,
    examinerId: 'u-examiner',
    assignedTo: students,
    createdBy: 'u-admin',
    questions: [
      {
        id: 'srs-q1', title: 'Functional vs non-functional', maxMarks: 20,
        text: 'Distinguish functional from non-functional requirements. Give two examples of each for an online examination system.',
        keywords: ['functional', 'non-functional', 'performance', 'usability'],
        rubric: [],
      },
      {
        id: 'srs-q2', title: 'Use case elements', maxMarks: 20,
        text: 'List the main elements of a use case description and write one for "Submit exam".',
        keywords: ['actor', 'precondition', 'main flow', 'postcondition'],
        rubric: [],
      },
    ],
  };

  const db = {
    id: 'exam-db-normalisation',
    course: 'CS-301',
    subject: 'Database Systems',
    title: 'Database Systems: Normalisation Quiz',
    startsAt: new Date(now - 4 * HOUR).toISOString(),
    endsAt: new Date(now - 3 * HOUR).toISOString(),
    durationMin: 60,
    published: true,
    examinerId: 'u-examiner',
    assignedTo: students,
    createdBy: 'u-admin',
    questions: [
      {
        id: 'dbq1', title: 'Functional dependencies', maxMarks: 10,
        text: 'Define a functional dependency and give one example from a Student-Course table.',
        keywords: ['functional dependency', 'determinant', 'example'],
        rubric: [],
      },
      {
        id: 'dbq2', title: '3NF decomposition', maxMarks: 15,
        text: 'Decompose R(A, B, C, D) with functional dependencies A → B and B → C into third normal form. Show each step.',
        keywords: ['transitive dependency', '3NF', 'decomposition'],
        rubric: [
          { id: 'dbq2-r1', text: 'Identifies the transitive dependency B → C', points: 5 },
          { id: 'dbq2-r2', text: 'Produces correct 3NF relations', points: 7 },
          { id: 'dbq2-r3', text: 'States the candidate key', points: 3 },
        ],
      },
      {
        id: 'dbq3', title: 'Lossless join', maxMarks: 10,
        text: 'Explain what a lossless-join decomposition is and how to check for one.',
        keywords: ['lossless join', 'common attribute', 'key'],
        rubric: [],
      },
    ],
  };

  const submissions = [
    // Faheem: marked, so results are visible to the student
    makeSub({
      id: 'sub-faheem-db', examId: db.id, studentId: 'u-faheem', candidateCode: 'CND-0962',
      status: 'marked', startedAt: new Date(now - 3.9 * HOUR).toISOString(),
      submittedAt: new Date(now - 3.4 * HOUR).toISOString(),
      answers: makeAnswers(db.questions, 1, 2),
      doneQuestions: ['dbq1', 'dbq2', 'dbq3'],
      marks: { dbq1: 8, dbq2: 12, dbq3: 6 },
      rubric: { dbq2: ['dbq2-r1', 'dbq2-r2'] },
      feedback: {
        dbq1: 'Clear definition. Add a worked example using Student ID as the determinant.',
        dbq2: 'Transitive dependency found correctly. The candidate key step is missing.',
        dbq3: 'Explain the test with a worked example to earn full marks.',
      },
    }),
    // Hira and Ali: submitted, awaiting marks. Ali's Q2 has low recognition confidence.
    makeSub({
      id: 'sub-hira-db', examId: db.id, studentId: 'u-hira', candidateCode: 'CND-2741',
      status: 'submitted', startedAt: new Date(now - 3.9 * HOUR).toISOString(),
      submittedAt: new Date(now - 3.5 * HOUR).toISOString(),
      answers: makeAnswers(db.questions, 2, 1),
      doneQuestions: ['dbq1', 'dbq2', 'dbq3'],
      aiReviews: {
        dbq1: aiReview('A functional dependency X → Y holds when X determines Y uniquely.', 0.91, 'high', ['functional dependency', 'determinant'], ['example']),
        dbq2: aiReview('B determines C, so C is transitive. Split into AB and BC.', 0.84, 'partial', ['transitive dependency'], ['candidate key', '3NF']),
        dbq3: aiReview('A lossless join keeps all tuples when the parts are joined again.', 0.79, 'high', ['lossless join'], ['common attribute']),
      },
    }),
    makeSub({
      id: 'sub-ali-db', examId: db.id, studentId: 'u-ali', candidateCode: 'CND-5108',
      status: 'submitted', startedAt: new Date(now - 3.85 * HOUR).toISOString(),
      submittedAt: new Date(now - 3.45 * HOUR).toISOString(),
      answers: makeAnswers(db.questions, 3, 1),
      doneQuestions: ['dbq1', 'dbq2'],
      aiReviews: {
        dbq1: aiReview('A functional dependency links a determinant to a dependent attribute.', 0.88, 'high', ['functional dependency'], ['example']),
        dbq2: aiReview('', 0.42, 'low', [], []),
        dbq3: aiReview('Checking the decomposition by joining back the relations.', 0.73, 'partial', ['lossless join'], ['key']),
      },
    }),
    // Hira is in the middle of the Data Structures midterm
    makeSub({
      id: 'sub-hira-dsa', examId: dsa.id, studentId: 'u-hira', candidateCode: 'CND-2741',
      status: 'in_progress', startedAt: new Date(now - 20 * 60000).toISOString(), submittedAt: null,
      answers: { 'dsa-q1': [sampleSheet(77, 3)] },
      doneQuestions: [],
    }),
  ];

  const audit = [
    { id: 'log-1', at: new Date(now - 6 * HOUR).toISOString(), userId: 'u-admin', action: 'exam_create', details: 'Database Systems: Normalisation Quiz' },
    { id: 'log-2', at: new Date(now - 4 * HOUR + 60000).toISOString(), userId: 'u-faheem', action: 'exam_start', details: 'Database Systems: Normalisation Quiz' },
    { id: 'log-3', at: new Date(now - 3.4 * HOUR).toISOString(), userId: 'u-faheem', action: 'submit', details: 'Database Systems: Normalisation Quiz' },
    { id: 'log-4', at: new Date(now - 3.3 * HOUR).toISOString(), userId: 'u-examiner', action: 'examiner_access', details: 'CND-0962 · Database Systems: Normalisation Quiz' },
    { id: 'log-5', at: new Date(now - 3.2 * HOUR).toISOString(), userId: 'u-examiner', action: 'marks_entry', details: 'CND-0962 · 3NF decomposition = 12/15' },
    { id: 'log-6', at: new Date(now - 1 * HOUR).toISOString(), userId: 'u-admin', action: 'login', details: '' },
  ];

  return { users, exams: [dsa, srs, db], submissions, audit };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : makeSeed();
    // Make sure seed accounts always exist, even if local data is partial
    const seed = makeSeed();
    for (const u of seed.users) if (!data.users.some((x) => x.id === u.id)) data.users.push(u);
    for (const e of seed.exams) if (!data.exams.some((x) => x.id === e.id)) data.exams.push(e);
    return data;
  } catch {
    return makeSeed();
  }
}

let db = load();

export function getDb() {
  return db;
}

export function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

export function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function logAudit(userId, action, details = '') {
  db.audit.push({ id: uid('log'), at: new Date().toISOString(), userId, action, details });
  persist();
}

export function resetDemo() {
  localStorage.removeItem(STORAGE_KEY);
  db = makeSeed();
  persist();
}

export { DAY, HOUR };
