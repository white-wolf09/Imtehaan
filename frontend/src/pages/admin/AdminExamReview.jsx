import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getExamAdmin, listUsers } from '../../api/examApi.js';
import { PageHeader, Card, Badge, Alert, Loading } from '../../components/ui.jsx';
import { formatDateTime } from '../../lib/format.js';

const WINDOW = {
  upcoming: { label: 'Upcoming', tone: 'blue' },
  live: { label: 'Live now', tone: 'green' },
  closed: { label: 'Closed', tone: 'neutral' },
};

// Read-only view of one published exam, shown as it is, with live progress.
export default function AdminExamReview() {
  const { examId } = useParams();
  const { user } = useAuth();
  const [exam, setExam] = useState(null);
  const [students, setStudents] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    getExamAdmin(user.id, examId).then(setExam).catch((e) => setError(e.message));
    listUsers(user.id).then((all) => setStudents(all.filter((u) => u.role === 'student')));
  }, [examId, user.id]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!exam) return <Loading>Loading exam…</Loading>;

  const w = WINDOW[exam.window] ?? WINDOW.closed;
  const assigned = students.filter((s) => exam.assignedTo.includes(s.id));

  return (
    <>
      <Link to="/admin/exams" className="st-back"><ArrowLeft size={16} aria-hidden="true" /> All exams</Link>
      <PageHeader
        eyebrow={`${exam.course} · ${exam.kind === 'quiz' ? 'Quiz' : exam.kind === 'midterm' ? 'Midterm' : 'Final'}`}
        title={exam.title}
        subtitle={`Set by ${exam.examinerName} · ${exam.questions.length} questions · ${exam.totalMarks} marks · View only`}
        actions={<Badge tone={w.tone}>{w.label}</Badge>}
      />

      <Card title="Exam details">
        <div className="form-grid">
          <div><div className="field-label">Opens</div><div>{formatDateTime(exam.startsAt)}</div></div>
          <div><div className="field-label">Closes</div><div>{formatDateTime(exam.endsAt)}</div></div>
          <div><div className="field-label">Duration</div><div>{exam.durationMin} min</div></div>
          <div><div className="field-label">Template</div><div>{exam.template === 'mcq' ? 'MCQ test' : 'Written answers'}</div></div>
        </div>
      </Card>

      <Card title="Progress">
        <div className="form-grid">
          <div><div className="field-label">Students assigned</div><div>{exam.progress.assigned}</div></div>
          <div><div className="field-label">In progress</div><div>{exam.progress.started}</div></div>
          <div><div className="field-label">Submitted</div><div>{exam.progress.submitted}</div></div>
          <div><div className="field-label">Marked</div><div>{exam.progress.marked}</div></div>
        </div>
      </Card>

      <Card title="Sections and students">
        <p className="muted">Sections: {exam.sections?.length ? exam.sections.join(', ') : 'none'}</p>
        <p className="muted">Students: {assigned.length ? assigned.map((s) => `${s.name} (${s.studentId})`).join(', ') : 'none assigned yet'}</p>
      </Card>

      <Card title="Questions" subtitle={exam.template === 'mcq' ? 'The marked option is the correct answer.' : 'Rubric criteria and marks.'}>
        <div className="stack">
          {exam.questions.map((q, qi) => (
            <div key={q.id} className="q-edit">
              <div className="q-edit-head">
                <strong>Q{qi + 1}. {q.title || 'Untitled'}</strong>
                <span className="muted">{q.maxMarks} marks</span>
              </div>
              <p className="quote" style={{ marginBottom: 8 }}>{q.text}</p>
              {exam.template === 'mcq' && (
                <div className="mcq-list">
                  {q.options.map((o, oi) => (
                    <div key={o.id ?? oi} className={`mcq-option ${q.correctIndex === oi ? 'correct' : ''}`}>
                      <span className="mcq-letter">{String.fromCharCode(65 + oi)}</span>
                      <span style={{ flex: 1 }}>{o.text}</span>
                      {q.correctIndex === oi && <span className="muted" style={{ fontSize: 12 }}>Correct answer</span>}
                    </div>
                  ))}
                </div>
              )}
              {exam.template !== 'mcq' && q.rubric?.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
                  {q.rubric.map((r) => (
                    <li key={r.id}>{r.text} <span className="muted">({r.points} pts)</span></li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
