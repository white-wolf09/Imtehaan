import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getScriptForExaminer, nextUnmarkedScript } from '../../api/examApi.js';
import { Card, Button, Alert, Loading, Badge } from '../../components/ui.jsx';
import { formatDateTime, percent } from '../../lib/format.js';

// Shown after final submission
export default function FinalDone() {
  const { submissionId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [none, setNone] = useState(false);

  useEffect(() => {
    getScriptForExaminer(user.id, submissionId).then(setData).catch((e) => setError(e.message));
  }, [submissionId, user.id]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) return <Loading>Loading…</Loading>;

  const { submission, exam, candidateCode, rollId, studentName } = data;
  const possible = exam.questions.reduce((s, q) => s + q.maxMarks, 0);
  const awarded = exam.questions.reduce((s, q) => s + (submission.marks[q.id] ?? 0), 0);

  const openNext = async () => {
    const id = await nextUnmarkedScript(user.id, submissionId);
    if (id) navigate(`/examiner/script/${id}`);
    else setNone(true);
  };

  return (
    <div style={{ maxWidth: 640, margin: '24px auto', textAlign: 'center' }}>
      <div className="done-icon" aria-hidden="true" style={{ display: 'inline-flex', width: 64, height: 64, borderRadius: '50%', alignItems: 'center', justifyContent: 'center', background: 'var(--green-soft)', color: 'var(--green)' }}>
        <CheckCircle2 size={34} />
      </div>
      <h1 className="page-title" style={{ marginTop: 16 }}>Marks submitted successfully</h1>
      <p className="muted">Your assessment is complete. Final marks are recorded in the audit log.</p>

      {none && <div style={{ margin: '16px 0', textAlign: 'left' }}><Alert tone="info">No unmarked scripts are left in your queue.</Alert></div>}

      <Card>
        <div className="stack" style={{ textAlign: 'left' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="mono" style={{ fontWeight: 600 }}>Candidate {candidateCode}</span>
            <Badge tone="green">Final</Badge>
          </div>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <div>{exam.title}</div>
              <div className="muted" style={{ fontSize: 13 }}>{exam.course} · {exam.questions.length} questions</div>
            </div>
            <div className="mono" style={{ fontSize: 26, fontWeight: 700 }}>{awarded} / {possible}</div>
          </div>
          <div className="muted" style={{ fontSize: 14 }}>{percent(awarded, possible)}% · Submitted {formatDateTime(submission.finalizedAt)}</div>
          {rollId && <div className="muted" style={{ fontSize: 14 }}>{studentName} · Roll ID {rollId}</div>}
          <div className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line-soft)', paddingTop: 12 }}>
            <span className="muted">Audit reference</span>
            <span className="mono">{submission.auditRef}</span>
          </div>
        </div>
      </Card>

      <div className="row" style={{ justifyContent: 'center', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
        <Link className="btn btn-secondary btn-md" to="/examiner/queue">Back to queue</Link>
        <Button icon={CheckCircle2} onClick={openNext}>Open next unmarked</Button>
      </div>
    </div>
  );
}
