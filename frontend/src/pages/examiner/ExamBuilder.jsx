import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Send, Trash2, UploadCloud } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  getExaminerExam, listCoursesForExaminer, listSectionsForCourse, saveExamDraft, publishExam, generateExamQuestions, MCQ_OPTION_COUNT,
} from '../../api/examApi.js';
import { PageHeader, Card, Field, Button, Alert, Loading, Badge } from '../../components/ui.jsx';
import { fromLocalInput, toLocalInput } from '../../lib/format.js';


const blankOptions = () => Array.from({ length: MCQ_OPTION_COUNT }, () => ({ text: '' }));
const blankQuestion = (template) => ({
  id: undefined, title: '', text: '', note: '', maxMarks: '', keywords: '', rubric: [],
  options: blankOptions(), correctIndex: null,
});

function defaultForm() {
  const start = new Date(Date.now());
  const end = new Date(Date.now() + 3 * 60 * 60000);
  return {
    id: undefined, kind: 'quiz', template: 'descriptive', title: '', course: '', subject: '', durationMin: 60,
    startsAt: toLocalInput(start.toISOString()), endsAt: toLocalInput(end.toISOString()),
    sectionIds: [], status: 'draft', reviewNote: '', questions: [blankQuestion('descriptive')],
  };
}

function fromExam(exam) {
  return {
    id: exam.id, kind: exam.kind, template: exam.template, title: exam.title, course: exam.course, subject: exam.subject ?? '',
    durationMin: exam.durationMin, startsAt: toLocalInput(exam.startsAt), endsAt: toLocalInput(exam.endsAt),
    sectionIds: exam.sectionIds ?? [], status: exam.status, reviewNote: exam.reviewNote ?? '',
    questions: exam.questions.map((q) => ({
      id: q.id, title: q.title ?? '', text: q.text, note: q.note ?? '', maxMarks: q.maxMarks,
      keywords: (q.keywords ?? []).join(', '),
      rubric: (q.rubric ?? []).map((r) => ({ id: r.id, text: r.text, points: r.points })),
      options: q.options ?? blankOptions(), correctIndex: q.correctIndex ?? null,
    })),
  };
}

const KIND_OPTIONS = [
  { value: 'quiz', title: 'Quiz', text: 'Short test. Set the time and sections, then publish.' },
  { value: 'midterm', title: 'Midterm / Final', text: 'Major exam. Set the time and sections, then publish.' },
];
const TEMPLATE_OPTIONS = [
  { value: 'descriptive', title: 'Written answers', text: 'Handwritten answers marked against a rubric.' },
  { value: 'mcq', title: 'MCQ test', text: 'Four options per question. You mark the correct option; students never see it.' },
];

export default function ExamBuilder() {
  const { examId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const isNew = !examId;

  const [form, setForm] = useState(null);
  const [courses, setCourses] = useState([]);
  const [qMode, setQMode] = useState('manual'); // 'manual' | 'ai'
  const [aiTopic, setAiTopic] = useState('');
  const [aiCount, setAiCount] = useState(5);
  const [aiFile, setAiFile] = useState(null);
  const [aiBusy, setAiBusy] = useState('');
  const [aiError, setAiError] = useState('');
  const [sections, setSections] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listCoursesForExaminer(user.id).then(setCourses);
    if (isNew) setForm(defaultForm());
    else getExaminerExam(user.id, examId).then((exam) => setForm(fromExam(exam))).catch((e) => setError(e.message));
  }, [examId, isNew, user.id]);

  // Sections are listed only for the chosen course
  useEffect(() => {
    if (!form?.course) { setSections([]); return; }
    listSectionsForCourse(user.id, form.course).then(setSections);
  }, [form?.course, user.id]);

  const locked = form ? form.status !== 'draft' : false;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setQuestion = (i, patch) =>
    setForm((f) => ({ ...f, questions: f.questions.map((q, idx) => (idx === i ? { ...q, ...patch } : q)) }));
  const setOption = (qi, oi, text) =>
    setForm((f) => ({
      ...f,
      questions: f.questions.map((q, idx) =>
        idx === qi ? { ...q, options: q.options.map((o, j) => (j === oi ? { text } : o)) } : q
      ),
    }));
  const toggleSection = (id) =>
    set({ sectionIds: form.sectionIds.includes(id) ? form.sectionIds.filter((x) => x !== id) : [...form.sectionIds, id] });
  const chooseCourse = (code) => set({ course: code, sectionIds: [] });
  const chosen = sections.filter((s) => form?.sectionIds.includes(s.id));
  const studentTotal = chosen.reduce((n, s) => n + s.studentCount, 0);

  const totalMarks = useMemo(() => (form ? form.questions.reduce((s, q) => s + (Number(q.maxMarks) || 0), 0) : 0), [form]);

  if (!form) return <Loading>Loading exam…</Loading>;

  const payload = () => ({
    id: form.id,
    kind: form.kind,
    template: form.template,
    title: form.title,
    course: form.course,
    subject: form.subject,
    durationMin: Number(form.durationMin),
    startsAt: fromLocalInput(form.startsAt),
    endsAt: fromLocalInput(form.endsAt),
    sectionIds: form.sectionIds,
    questions: form.questions.map((q) => ({
      id: q.id,
      title: q.title,
      text: q.text,
      note: q.note,
      maxMarks: Number(q.maxMarks),
      keywords: q.keywords.split(',').map((k) => k.trim()).filter(Boolean),
      rubric: form.template === 'descriptive' ? q.rubric.filter((r) => r.text.trim()).map((r) => ({ id: r.id, text: r.text, points: Number(r.points) })) : [],
      options: form.template === 'mcq' ? q.options : undefined,
      correctIndex: form.template === 'mcq' ? q.correctIndex : undefined,
    })),
  });

  // Save first so the action always uses the latest content, then run the action
  const run = async (action) => {
    setError('');
    setBusy(true);
    try {
      const saved = await saveExamDraft(user.id, payload());
      if (action === 'publish') await publishExam(user.id, saved.id);
      navigate('/examiner/exams');
    } catch (e) {
      setError(e.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  const isBlankQuestion = (q) =>
    !q.title.trim() &&
    !q.text.trim() &&
    !q.maxMarks &&
    !q.keywords.trim() &&
    q.rubric.length === 0 &&
    q.options.every((o) => !o.text.trim());

  const generateWithAi = async (targetTemplate) => {
    if (locked) return;
    setAiError('');
    const countNum = Number(aiCount);
    if (!Number.isInteger(countNum) || countNum < 1 || countNum > 50) {
      setAiError('Enter how many questions/MCQs to generate (1 to 50).');
      return;
    }
    if (!aiTopic.trim() && !aiFile) {
      setAiError('Enter a topic name or upload a document (PDF, PPTX, DOCX, TXT).');
      return;
    }
    setAiBusy(targetTemplate);
    try {
      const { questions: generated } = await generateExamQuestions({
        kind: form.kind,
        template: targetTemplate,
        topic: aiTopic,
        count: countNum,
        file: aiFile,
      });
      const mapped = generated.map((q) => ({
        id: undefined,
        title: q.title ?? '',
        text: q.text ?? '',
        note: q.note ?? '',
        maxMarks: q.maxMarks ?? (targetTemplate === 'mcq' ? 1 : 5),
        keywords: Array.isArray(q.keywords) ? q.keywords.join(', ') : '',
        rubric: Array.isArray(q.rubric)
          ? q.rubric.map((r) => ({ id: undefined, text: r.text ?? '', points: r.points ?? 0 }))
          : [],
        options:
          targetTemplate === 'mcq'
            ? Array.from({ length: MCQ_OPTION_COUNT }, (_, i) => ({ text: q.options?.[i]?.text ?? q.options?.[i] ?? '' }))
            : blankOptions(),
        correctIndex: targetTemplate === 'mcq' ? (Number.isInteger(q.correctIndex) ? q.correctIndex : 0) : null,
      }));
      const kept = form.template === targetTemplate ? form.questions.filter((q) => !isBlankQuestion(q)) : [];
      set({ template: targetTemplate, questions: [...kept, ...mapped] });
      setQMode('manual');
    } catch (e) {
      setAiError(e.message);
    } finally {
      setAiBusy('');
    }
  };

  return (
    <>
      <Link to="/examiner/exams" className="st-back"><ArrowLeft size={16} aria-hidden="true" /> Assigned exams</Link>
      <PageHeader
        title={isNew ? 'Create exam' : 'Edit exam'}
        subtitle={`${form.questions.length} questions · ${totalMarks} marks in total`}
        actions={
          !locked && (
            <>
              <Button variant="secondary" onClick={() => run('draft')} disabled={busy}>Save as draft</Button>
              <Button onClick={() => run('publish')} disabled={busy} icon={UploadCloud}>{busy ? 'Saving…' : 'Publish exam'}</Button>
            </>
          )
        }
      />

      {error && <div style={{ marginBottom: 16 }}><Alert tone="error">{error}</Alert></div>}
      {locked && <div style={{ marginBottom: 16 }}><Alert tone="info">This exam is published and can no longer be edited.</Alert></div>}

      <form onSubmit={(e) => e.preventDefault()} noValidate>
        <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <Card title="1. Exam type" subtitle="Choose what you are creating and how it is answered.">
            <div className="form-grid">
              <div className="span-2">
                <div className="field-label" style={{ marginBottom: 8 }}>Exam kind</div>
                <div className="choice-grid">
                  {KIND_OPTIONS.map((o) => (
                    <label key={o.value} className={`choice ${form.kind === o.value ? 'selected' : ''}`}>
                      <input type="radio" name="kind" checked={form.kind === o.value} onChange={() => set({ kind: o.value })} />
                      <span><strong>{o.title}</strong><span className="muted">{o.text}</span></span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="span-2">
                <div className="field-label" style={{ marginBottom: 8 }}>Template</div>
                <div className="choice-grid">
                  {TEMPLATE_OPTIONS.map((o) => (
                    <label key={o.value} className={`choice ${form.template === o.value ? 'selected' : ''}`}>
                      <input
                        type="radio"
                        name="template"
                        checked={form.template === o.value}
                        onChange={() =>
                          set({
                            template: o.value,
                            questions: form.questions.map((q) => ({
                              ...q,
                              options: q.options?.length === MCQ_OPTION_COUNT ? q.options : blankOptions(),
                              correctIndex: q.correctIndex ?? null,
                            })),
                          })
                        }
                      />
                      <span><strong>{o.title}</strong><span className="muted">{o.text}</span></span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </Card>

          <Card title="2. Exam details">
            <div className="form-grid">
              <Field label="Exam title" required className="span-2">
                <input value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Data Structures: Midterm" />
              </Field>
              <Field label="Course" required hint="Courses come from the sections imported by the administrator.">
                <select value={form.course} onChange={(e) => chooseCourse(e.target.value)}>
                  <option value="">Choose a course</option>
                  {[...new Set([...courses, ...(form.course ? [form.course] : [])])].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Subject">
                <input value={form.subject} onChange={(e) => set({ subject: e.target.value })} />
              </Field>
              <Field label="Opens" required>
                <input type="datetime-local" value={form.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
              </Field>
              <Field label="Closes" required>
                <input type="datetime-local" value={form.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />
              </Field>
              <Field label="Duration (minutes)" required hint="Timer starts when the student begins. It stops at the closing time even if the duration is longer.">
                <input type="number" min="1" max="300" value={form.durationMin} onChange={(e) => set({ durationMin: e.target.value })} />
              </Field>
            </div>
          </Card>

          <Card
            title="3. Sections"
            subtitle={form.course ? `${chosen.length} section(s) selected · ${studentTotal} students will sit this exam` : 'Choose a course to see its sections.'}
          >
            {!form.course && <p className="muted">Pick a course above. Its sections will appear here.</p>}
            {form.course && sections.length === 0 && (
              <p className="muted">No section takes {form.course}. Ask the administrator to import the section file on the Sections page.</p>
            )}
            {form.course && sections.length > 0 && (
              <div className="form-grid">
                {sections.map((sec) => (
                  <label key={sec.id} className="check">
                    <input type="checkbox" checked={form.sectionIds.includes(sec.id)} onChange={() => toggleSection(sec.id)} />
                    <span>
                      <strong>{sec.name}</strong>{' '}
                      <span className="muted" style={{ fontSize: 13 }}>{sec.program} · {sec.studentCount} students</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </Card>

          <Card title="4. Questions" subtitle={form.template === 'mcq' ? 'Mark the correct option. Students see the options but not which one is correct.' : 'Add a rubric to split marks into criteria. Rubric points must add up to the question marks.'}>
            <div className="choice-grid" style={{ marginBottom: 16 }} role="radiogroup" aria-label="How to create questions">
              <label className={`choice ${qMode === 'manual' ? 'selected' : ''}`}>
                <input type="radio" name="qmode" checked={qMode === 'manual'} onChange={() => setQMode('manual')} />
                <span><strong>Write questions manually</strong><span className="muted">Type each question, its marks and its options yourself.</span></span>
              </label>
              <label className={`choice ${qMode === 'ai' ? 'selected' : ''}`}>
                <input type="radio" name="qmode" checked={qMode === 'ai'} onChange={() => setQMode('ai')} />
                <span><strong>Create with AI</strong><span className="muted">Generate questions from a topic or a document (PDF, PPTX, DOCX, TXT).</span></span>
              </label>
            </div>
            {qMode === 'ai' ? (
              <div className="stack">
                {aiError && <Alert tone="error">{aiError}</Alert>}
                <div className="form-grid">
                  <Field label="Topic name" hint="Generate MCQs or questions from a topic (optional if a file is uploaded).">
                    <input
                      value={aiTopic}
                      onChange={(e) => setAiTopic(e.target.value)}
                      placeholder="e.g. Photosynthesis, Binary search trees"
                    />
                  </Field>
                  <Field label="Number of MCQs / questions" hint="Choose how many to generate (1–50).">
                    <input
                      type="number"
                      min="1"
                      max="50"
                      value={aiCount}
                      onChange={(e) => setAiCount(e.target.value)}
                    />
                  </Field>
                </div>
                <Field label="Or upload a document (PDF, PPTX, DOCX, TXT)" hint="Supported files: .pdf, .pptx, .docx, .txt">
                  <input
                    type="file"
                    accept=".pdf,.pptx,.docx,.txt,.md"
                    onChange={(e) => setAiFile(e.target.files?.[0] ?? null)}
                  />
                </Field>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <Button variant="secondary" disabled={Boolean(aiBusy)} onClick={() => generateWithAi('mcq')}>
                    {aiBusy === 'mcq' ? 'Generating MCQs…' : 'Generate MCQs'}
                  </Button>
                  <Button variant="secondary" disabled={Boolean(aiBusy)} onClick={() => generateWithAi('descriptive')}>
                    {aiBusy === 'descriptive' ? 'Generating questions…' : 'Generate questions'}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="stack">
              {form.questions.map((q, qi) => {
                const rubricSum = q.rubric.reduce((s, r) => s + (Number(r.points) || 0), 0);
                const rubricUsed = q.rubric.some((r) => r.text.trim());
                const mismatch = rubricUsed && rubricSum !== Number(q.maxMarks);
                return (
                  <div key={qi} className="q-edit">
                    <div className="q-edit-head">
                      <strong>Question {qi + 1}</strong>
                      {form.questions.length > 1 && (
                        <Button variant="danger" size="sm" icon={Trash2} onClick={() => set({ questions: form.questions.filter((_, idx) => idx !== qi) })}>Remove</Button>
                      )}
                    </div>

                    <div className="form-grid">
                      <Field label="Short title">
                        <input value={q.title} onChange={(e) => setQuestion(qi, { title: e.target.value })} />
                      </Field>
                      <Field label="Marks for this question" required hint="Enter the marks yourself. Each question can have different marks.">
                        <input type="number" min="1" placeholder="e.g. 5" value={q.maxMarks} onChange={(e) => setQuestion(qi, { maxMarks: e.target.value })} />
                      </Field>
                      <Field label="Question text" required className="span-2">
                        <textarea className="textarea" rows={3} value={q.text} onChange={(e) => setQuestion(qi, { text: e.target.value })} />
                      </Field>
                      <Field label="Instructions for the student (optional)" className="span-2">
                        <input value={q.note} onChange={(e) => setQuestion(qi, { note: e.target.value })} />
                      </Field>
                      {form.template === 'descriptive' && (
                        <Field label="Expected concepts (for AI assistance)" hint="Comma separated. Shown to the examiner as suggestions only." className="span-2">
                          <input value={q.keywords} onChange={(e) => setQuestion(qi, { keywords: e.target.value })} placeholder="separate chaining, load factor" />
                        </Field>
                      )}
                    </div>

                    {form.template === 'mcq' ? (
                      <div style={{ marginTop: 12 }}>
                        <div className="field-label" style={{ marginBottom: 8 }}>Options (mark the correct one)</div>
                        <div className="stack" style={{ gap: 8 }}>
                          {q.options.map((o, oi) => (
                            <div key={oi} className="rubric-row">
                              <input
                                type="radio"
                                name={`correct-${qi}`}
                                aria-label={`Option ${String.fromCharCode(65 + oi)} is correct`}
                                checked={q.correctIndex === oi}
                                onChange={() => setQuestion(qi, { correctIndex: oi })}
                              />
                              <input
                                className="input"
                                aria-label={`Option ${String.fromCharCode(65 + oi)}`}
                                value={o.text}
                                placeholder={`Option ${String.fromCharCode(65 + oi)}`}
                                onChange={(e) => setOption(qi, oi, e.target.value)}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="field-label" style={{ marginBottom: 8, marginTop: 12 }}>Rubric (optional)</div>
                        {q.rubric.length > 0 && (
                          <div className="stack" style={{ gap: 8 }}>
                            {q.rubric.map((r, ri) => (
                              <div key={ri} className="rubric-row">
                                <input className="input" aria-label={`Criterion ${ri + 1}`} value={r.text} placeholder="Criterion" onChange={(e) => setQuestion(qi, { rubric: q.rubric.map((x, j) => (j === ri ? { ...x, text: e.target.value } : x)) })} />
                                <input className="input" aria-label={`Points for criterion ${ri + 1}`} type="number" min="0" value={r.points} onChange={(e) => setQuestion(qi, { rubric: q.rubric.map((x, j) => (j === ri ? { ...x, points: e.target.value } : x)) })} />
                                <button type="button" className="icon-btn" aria-label={`Remove criterion ${ri + 1}`} onClick={() => setQuestion(qi, { rubric: q.rubric.filter((_, j) => j !== ri) })}>
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
                          <Button variant="ghost" size="sm" icon={Plus} onClick={() => setQuestion(qi, { rubric: [...q.rubric, { id: undefined, text: '', points: 2 }] })}>Add criterion</Button>
                          {rubricUsed && (
                            <span className={`rubric-total ${mismatch ? 'bad' : ''}`}>
                              Rubric total {rubricSum} / {q.maxMarks}{mismatch ? ' · must match the marks' : ' · matches'}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <div>
                <Button variant="secondary" icon={Plus} onClick={() => set({ questions: [...form.questions, blankQuestion(form.template)] })}>Add question</Button>
              </div>
                          </div>
            )}
          </Card>
        </fieldset>
      </form>
    </>
  );
}
