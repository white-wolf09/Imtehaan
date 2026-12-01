import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getScriptForExaminer, finalSubmitScript, nextUnmarkedScript } from '../../api/examApi.js';
import { PageHeader, Card, Badge, Button, Alert, Loading, Modal, Field } from '../../components/ui.jsx';
import { percent } from '../../lib/format.js';

// Final check: review every mark, write overall feedback, then submit final marks
export default function FinalCheck() {
  const { submissionId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getScriptForExaminer(user.id, submissionId)
      .then((d) => {
        setData(d);
        setFeedback(d.submission.overallFeedback ?? '');
        if (d.submission.status === 'final') navigate(`/examiner/script/${submissionId}/done`, { replace: true });
      })
      .catch((e) => setError(e.message));
  }, [submissionId, user.id, navigate]);

  if (error && !data) return <Alert tone="error">{error}</Alert>;
  if (!data) return <Loading>Loading final check…</Loading>;

  const { submission, exam, candidateCode, rollId, studentName } = data;
  const possible = exam.questions.reduce((s, q) => s + q.maxMarks, 0);
  const awarded = exam.questions.reduce((s, q) => s + (submission.marks[q.id] ?? 0), 0);
  const allMarked = exam.questions.every((q) => submission.marks[q.id] !== undefined);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await finalSubmitScript(user.id, submissionId, feedback);
      navigate(`/examiner/script/${submissionId}/done`);
    } catch (e) {
      setError(e.message);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Link to={`/examiner/script/${submissionId}`} className="st-back"><ArrowLeft size={16} aria-hidden="true" /> Back to script</Link>
      <PageHeader
        eyebrow="Final check"
        title="Review and submit marks"
        subtitle={`Check each question and the overall feedback before you submit. ${exam.title}`}
        actions={<Badge tone={allMarked ? 'green' : 'amber'}>{allMarked ? 'All questions marked' : 'Some questions not marked'}</Badge>}
      />

      {error && <div style={{ marginBottom: 16 }}><Alert tone="error">{error}</Alert></div>}
      {!allMarked && (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="warning">Mark every question before final submission. <Link to={`/examiner/script/${submissionId}`}>Go back to the script</Link></Alert>
        </div>
      )}

      <div className="split">
        <Card>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th scope="col">Question</th><th scope="col">Topic</th><th scope="col" className="num">Marks</th><th scope="col">Status</th></tr>
              </thead>
              <tbody>
                {exam.questions.map((q, i) => {
                  const m = submission.marks[q.id];
                  return (
                    <tr key={q.id}>
                      <td><strong>Q{i + 1}</strong></td>
                      <td>{q.title || q.text.slice(0, 48)}</td>
                      <td className="num">{m !== undefined ? `${m} / ${q.maxMarks}` : <span className="muted">— / {q.maxMarks}</span>}</td>
                      <td>{m !== undefined ? <Badge tone="green" icon={CheckCircle2}>Saved</Badge> : <Badge tone="amber">Not marked</Badge>}</td>
                    </tr>
                  );
                })}
                <tr style={{ background: 'var(--brand-soft)' }}>
                  <td colSpan={2}><strong>Total marks</strong><div className="muted" style={{ fontSize: 13 }}>{exam.questions.length} questions</div></td>
                  <td className="num"><strong className="mono" style={{ fontSize: 18 }}>{awarded} / {possible}</strong></td>
                  <td>{percent(awarded, possible)}%</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 20 }}>
            <Field label="Overall feedback" hint="Visible to the candidate after results are released.">
              <textarea className="textarea" rows={5} maxLength={4000} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Summarise strengths and what to improve." />
            </Field>
          </div>
        </Card>

        <Card title="Ready to submit">
          <div className="stack">
            <div className="mono" style={{ fontSize: 28, fontWeight: 700 }}>{awarded} <span className="muted" style={{ fontSize: 16 }}>/ {possible}</span></div>
            <div className="muted">Out of {possible} marks · {percent(awarded, possible)}%</div>
            <div className="muted" style={{ fontSize: 14 }}>Candidate <span className="mono">{candidateCode}</span>{rollId && <> · {studentName} · Roll ID {rollId}</>}</div>
            <Button size="lg" icon={CheckCircle2} disabled={!allMarked || busy} onClick={() => setConfirming(true)}>Submit final marks</Button>
            <Link to={`/examiner/script/${submissionId}`} className="btn btn-ghost btn-md" style={{ justifyContent: 'center' }}>Return to marking</Link>
            <p className="muted" style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'flex-start' }}>
              <ShieldCheck size={15} aria-hidden="true" /> Final marks are set only by you. Submission is recorded in the audit log and locks this script.
            </p>
          </div>
        </Card>
      </div>

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Submit final marks?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>Keep reviewing</Button>
            <Button onClick={submit} disabled={busy}>{busy ? 'Submitting…' : 'Submit final marks'}</Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>This will be recorded in the audit log.</p>
        <p className="muted" style={{ margin: 0 }}>
          You are submitting <strong>{awarded} / {possible}</strong> for candidate <span className="mono">{candidateCode}</span>. After submission, this script is locked and changes require a moderation request.
        </p>
      </Modal>
    </>
  );
}
