import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getReceipt } from '../../api/examApi.js';
import { refId } from './utils.js';

export default function SubmittedPage() {
  const { submissionId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getReceipt(user.id, submissionId).then(setData).catch((e) => setError(e.message));
  }, [submissionId, user.id]);

  if (error) {
    return (
      <div className="st-page">
        <div className="st-error">{error} <Link to="/student">Back to dashboard</Link></div>
      </div>
    );
  }
  if (!data) return <div className="st-page"><p className="st-muted">Loading receipt…</p></div>;

  const { submission, exam, studentName, studentId } = data;
  const pages = Object.values(submission.answers).reduce(
    (n, pgs) => n + pgs.filter((p) => p.length > 0).length,
    0
  );

  return (
    <section className="st-page st-narrow">
      <div className="st-card st-receipt-card">
        <div className="st-success-icon"><Check size={34} /></div>
        <div className="st-center">
          <span className="st-pill st-pill-green"><Lock size={12} /> Submitted</span>
        </div>
        <h1 className="st-title center">Your work is in safe hands.</h1>
        <p className="st-muted center">Your answers are locked and securely stored</p>

        <div className="st-receipt">
          <div className="st-label">{exam.course} · {exam.subject}</div>
          <div className="st-row-title">{exam.title}</div>
          <dl>
            <div><dt>Student</dt><dd>{studentName} · {studentId}</dd></div>
            <div>
              <dt>Submitted at</dt>
              <dd>{new Date(submission.submittedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</dd>
            </div>
            <div>
              <dt>{exam.template === 'mcq' ? 'Questions' : 'Answer sheets'}</dt>
              <dd>
                {exam.template === 'mcq'
                  ? `${Object.keys(submission.choices ?? {}).length} of ${exam.questions.length} answered`
                  : `${exam.questions.length} questions · ${pages} pages received`}
              </dd>
            </div>
            <div><dt>Reference ID</dt><dd className="mono">{refId(submission.submittedAt, studentId)}</dd></div>
          </dl>
        </div>

        <button className="st-btn st-btn-primary wide" onClick={() => navigate('/student')}>
          Back to dashboard
        </button>
        {(submission.status === 'marked' || submission.status === 'final') && (
          <Link className="st-btn st-btn-outline wide" to={`/student/result/${submission.id}`}>
            View result
          </Link>
        )}
      </div>
    </section>
  );
}
