import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getExamAdmin, listUsers, saveExam } from '../../api/examApi.js';
import { PageHeader, Card, Field, Button, Alert, Loading } from '../../components/ui.jsx';
import { fromLocalInput, toLocalInput } from '../../lib/format.js';

const blankRubric = () => ({ id: undefined, text: '', points: 2 });
const blankQuestion = () => ({ id: undefined, title: '', text: '', note: '', maxMarks: 10, keywords: '', rubric: [] });

function defaultForm() {
  const start = new Date(Date.now() + 60 * 60000);
  const end = new Date(Date.now() + 3 * 60 * 60000);
  return {
    id: undefined,
    title: '',
    course: '',
    subject: '',
    durationMin: 60,
    startsAt: toLocalInput(start.toISOString()),
    endsAt: toLocalInput(end.toISOString()),
    examinerId: '',
    assignedTo: [],
    published: false,
    questions: [blankQuestion()],
  };
}

function fromExam(exam) {
  return {
    id: exam.id,
    title: exam.title,
    course: exam.course,
    subject: exam.subject ?? '',
    durationMin: exam.durationMin,
    startsAt: toLocalInput(exam.startsAt),
    endsAt: toLocalInput(exam.endsAt),
    examinerId: exam.examinerId,
    assignedTo: exam.assignedTo,
    published: exam.published,
    questions: exam.questions.map((q) => ({
      id: q.id,
      title: q.title ?? '',
      text: q.text,
      note: q.note ?? '',
      maxMarks: q.maxMarks,
      keywords: (q.keywords ?? []).join(', '),
      rubric: (q.rubric ?? []).map((r) => ({ id: r.id, text: r.text, points: r.points })),
    })),
  };
}

export default function ExamEditor() {
  const { examId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const isNew = !examId;

  const [form, setForm] = useState(null);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listUsers(user.id).then((all) => {
      setUsers(all);
      if (isNew) setForm((f) => f ?? { ...defaultForm(), examinerId: all.find((u) => u.role === 'examiner')?.id ?? '' });
    });
    if (!isNew) getExamAdmin(user.id, examId).then((exam) => setForm(fromExam(exam)));
  }, [examId, isNew, user.id]);

  const students = useMemo(() => users.filter((u) => u.role === 'student'), [users]);
  const examiners = useMemo(() => users.filter((u) => u.role === 'examiner'), [users]);

  if (!form) return <Loading>Loading exam…</Loading>;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setQuestion = (i, patch) =>
    setForm((f) => ({ ...f, questions: f.questions.map((q, idx) => (idx === i ? { ...q, ...patch } : q)) }));
  const setRubric = (qi, ri, patch) =>
    setForm((f) => ({
      ...f,
      questions: f.questions.map((q, idx) =>
        idx === qi ? { ...q, rubric: q.rubric.map((r, j) => (j === ri ? { ...r, ...patch } : r)) } : q
      ),
    }));
  const toggleStudent = (id) =>
    set({ assignedTo: form.assignedTo.includes(id) ? form.assignedTo.filter((x) => x !== id) : [...form.assignedTo, id] });
  const removeQuestion = (i) => setForm((f) => ({ ...f, questions: f.questions.filter((_, idx) => idx !== i) }));

  const submit = async (published) => {
    setError('');
    setSaving(true);
    try {
      await saveExam(user.id, {
        id: form.id,
        title: form.title,
        course: form.course,
        subject: form.subject,
        durationMin: Number(form.durationMin),
        startsAt: fromLocalInput(form.startsAt),
        endsAt: fromLocalInput(form.endsAt),
        examinerId: form.examinerId,
        assignedTo: form.assignedTo,
        published,
        questions: form.questions.map((q) => ({
          id: q.id,
          title: q.title,
          text: q.text,
          note: q.note,
          maxMarks: Number(q.maxMarks),
          keywords: q.keywords.split(',').map((k) => k.trim()).filter(Boolean),
          rubric: q.rubric.filter((r) => r.text.trim()).map((r) => ({ id: r.id, text: r.text, points: Number(r.points) })),
        })),
      });
      navigate('/admin/exams');
    } catch (e) {
      setError(e.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  };

  const totalMarks = form.questions.reduce((s, q) => s + (Number(q.maxMarks) || 0), 0);

  return (
    <>
      <Link to="/admin/exams" className="st-back"><ArrowLeft size={16} aria-hidden="true" /> All exams</Link>
      <PageHeader
        title={isNew ? 'Create exam' : 'Edit exam'}
        subtitle={`${form.questions.length} questions · ${totalMarks} marks in total`}
        actions={
          <>
            <Button variant="secondary" onClick={() => submit(false)} disabled={saving}>Save as draft</Button>
            <Button onClick={() => submit(true)} disabled={saving}>{saving ? 'Saving…' : 'Save and publish'}</Button>
          </>
        }
      />

      {error && <div style={{ marginBottom: 16 }}><Alert tone="error">{error}</Alert></div>}

      <form onSubmit={(e) => e.preventDefault()} noValidate>
        <Card title="1. Exam details">
          <div className="form-grid">
            <Field label="Exam title" required className="span-2">
              <input value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Data Structures: Midterm" />
            </Field>
            <Field label="Course code" required hint="Example: CS-214">
              <input value={form.course} onChange={(e) => set({ course: e.target.value })} />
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
            <Field label="Duration (minutes)" required hint="Timer starts when the student begins.">
              <input type="number" min="1" max="300" value={form.durationMin} onChange={(e) => set({ durationMin: e.target.value })} />
            </Field>
            <Field label="Examiner" required>
              <select value={form.examinerId} onChange={(e) => set({ examinerId: e.target.value })}>
                <option value="">Choose an examiner</option>
                {examiners.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </Field>
          </div>
        </Card>

        <Card title="2. Assign students" subtitle={`${form.assignedTo.length} selected. Only assigned students see this exam.`}>
          {students.length === 0 ? (
            <p className="muted">No student accounts yet. Add students in Users first.</p>
          ) : (
            <div className="form-grid">
              {students.map((s) => (
                <label key={s.id} className="check">
                  <input type="checkbox" checked={form.assignedTo.includes(s.id)} onChange={() => toggleStudent(s.id)} />
                  <span>{s.name} <span className="muted mono" style={{ fontSize: 13 }}>{s.studentId}</span></span>
                </label>
              ))}
            </div>
          )}
        </Card>

        <Card title="3. Questions and marking" subtitle="Add a rubric to split marks into criteria. Rubric points must add up to the question's marks.">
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
                      <Button variant="danger" size="sm" icon={Trash2} onClick={() => removeQuestion(qi)}>Remove</Button>
                    )}
                  </div>

                  <div className="form-grid">
                    <Field label="Short title">
                      <input value={q.title} onChange={(e) => setQuestion(qi, { title: e.target.value })} />
                    </Field>
                    <Field label="Marks" required>
                      <input type="number" min="1" value={q.maxMarks} onChange={(e) => setQuestion(qi, { maxMarks: e.target.value })} />
                    </Field>
                    <Field label="Question text" required className="span-2">
                      <textarea className="textarea" rows={3} value={q.text} onChange={(e) => setQuestion(qi, { text: e.target.value })} />
                    </Field>
                    <Field label="Instructions for the student (optional)" className="span-2">
                      <input value={q.note} onChange={(e) => setQuestion(qi, { note: e.target.value })} />
                    </Field>
                    <Field label="Expected concepts (for AI assistance)" hint="Comma separated. Used to check the answer and shown to the examiner as suggestions." className="span-2">
                      <input value={q.keywords} onChange={(e) => setQuestion(qi, { keywords: e.target.value })} placeholder="separate chaining, load factor" />
                    </Field>
                  </div>

                  <div>
                    <div className="field-label" style={{ marginBottom: 8 }}>Rubric (optional)</div>
                    {q.rubric.length > 0 && (
                      <div className="stack" style={{ gap: 8 }}>
                        {q.rubric.map((r, ri) => (
                          <div key={ri} className="rubric-row">
                            <input className="input" aria-label={`Criterion ${ri + 1}`} value={r.text} onChange={(e) => setRubric(qi, ri, { text: e.target.value })} placeholder="Criterion" />
                            <input className="input" aria-label={`Points for criterion ${ri + 1}`} type="number" min="0" value={r.points} onChange={(e) => setRubric(qi, ri, { points: e.target.value })} />
                            <button type="button" className="icon-btn" aria-label={`Remove criterion ${ri + 1}`} onClick={() => setQuestion(qi, { rubric: q.rubric.filter((_, j) => j !== ri) })}>
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
                      <Button variant="ghost" size="sm" icon={Plus} onClick={() => setQuestion(qi, { rubric: [...q.rubric, blankRubric()] })}>Add criterion</Button>
                      {rubricUsed && (
                        <span className={`rubric-total ${mismatch ? 'bad' : ''}`}>
                          Rubric total {rubricSum} / {q.maxMarks}
                          {mismatch ? ' · must match the marks' : ' · matches'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div>
              <Button variant="secondary" icon={Plus} onClick={() => setForm((f) => ({ ...f, questions: [...f.questions, blankQuestion()] }))}>
                Add question
              </Button>
            </div>
          </div>
        </Card>
      </form>
    </>
  );
}
