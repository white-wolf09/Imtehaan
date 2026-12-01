import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getStudentResult } from '../../api/examApi.js';
import HandwritingCanvas from '../../components/HandwritingCanvas.jsx';
import { formatShort, questionTitle } from './utils.js';

// Not in the design. Shows marks and feedback once the examiner has finished marking.
export default function ResultPage() {
  const { submissionId } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getStudentResult(user.id, submissionId).then(setData).catch((e) => setError(e.message));
  }, [submissionId, user.id]);

  if (error) {
    return (
      <div className="st-page">
        <div className="st-error">{error} <Link to="/student">Back to dashboard</Link></div>
      </div>
    );
  }
  if (!data) return <div className="st-page"><p className="st-muted">Loading result…</p></div>;

  const { submission, exam } = data;
  const awarded = exam.questions.reduce((s, q) => s + (submission.marks[q.id] ?? 0), 0);
  const possible = exam.questions.reduce((s, q) => s + q.maxMarks, 0);
  const percent = possible ? Math.round((awarded / possible) * 100) : 0;

  return (
    <section className="st-page">
      <Link to="/student" className="st-back"><ArrowLeft size={14} /> Dashboard</Link>

      <div className="st-hero">
        <div>
          <div className="st-label accent">{exam.course} · {exam.subject}</div>
          <h1 className="st-title">{exam.title}</h1>
          <p className="st-muted">
            Submitted {formatShort(submission.submittedAt)} · <span className="st-released"><CheckCircle2 size={13} /> Result released</span>
          </p>
        </div>
        <div className="st-score-card">
          <span className="st-label">Your score</span>
          <strong>{awarded} / {possible}</strong>
          <div className="st-bar"><span style={{ width: `${percent}%` }} /></div>
          <span className="st-small muted">{percent}%</span>
        </div>
      </div>

      {exam.questions.map((q, i) => {
        const pages = (submission.answers[q.id] ?? []).filter((p) => p.length > 0);
        return (
          <div key={q.id} className="st-card st-result-card">
            <div className="st-card-top">
              <h2 className="st-h3">Q{i + 1}. {questionTitle(q, i)}</h2>
              <span className="st-pill st-pill-mark">{submission.marks[q.id] ?? '—'} / {q.maxMarks}</span>
            </div>
            <p className="st-muted small">{q.text}</p>

            <div className="st-feedback">
              <div className="st-label">Examiner feedback</div>
              <p>{submission.feedback[q.id]?.trim() || 'No feedback written.'}</p>
            </div>

            <div className="st-label">Your answer</div>
            {q.options ? (
              <div className="mcq-list" aria-label="Selected option">
                {q.options.map((o, oi) => {
                  const picked = submission.choices?.[q.id] === oi;
                  return (
                    <div key={o.id ?? oi} className={`mcq-option ${picked ? 'selected' : ''}`}>
                      <span className="mcq-letter">{String.fromCharCode(65 + oi)}</span>
                      <span style={{ flex: 1 }}>{o.text}</span>
                      {picked && <span className="st-small muted">Your choice</span>}
                    </div>
                  );
                })}
                {submission.choices?.[q.id] === undefined && (
                  <p className="st-small muted">No option was selected for this question.</p>
                )}
              </div>
            ) : pages.length === 0 ? (
              <p className="st-small muted">No answer was written for this question.</p>
            ) : (
              pages.map((strokes, p) => (
                <div key={p} className="result-page">
                  <div className="st-small muted">Page {p + 1}</div>
                  <div className="sheet ruled">
                    <HandwritingCanvas strokes={strokes} readOnly />
                  </div>
                </div>
              ))
            )}
          </div>
        );
      })}

    </section>
  );
}
