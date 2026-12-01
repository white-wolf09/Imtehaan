import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, EyeOff, Play, ThumbsDown } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getScriptForExaminer, saveMarks, setAiDecision } from '../../api/examApi.js';
import HandwritingCanvas from '../../components/HandwritingCanvas.jsx';
import { Alert, Badge, Button, Card, Field, Loading, ScriptStatus } from '../../components/ui.jsx';
import { formatDateTime } from '../../lib/format.js';

const REPLAY_STEP_MS = 350;
const LOW_CONFIDENCE = 0.6;

export default function ScriptViewer() {
  const { submissionId } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [qIndex, setQIndex] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [replayCount, setReplayCount] = useState(null);

  useEffect(() => {
    getScriptForExaminer(user.id, submissionId).then(setData).catch((e) => setError(e.message));
  // Reload the full script so the identity appears as soon as the last question is marked
  }, [submissionId, user.id]);

  const question = data?.exam.questions[qIndex];
  const pages = question ? data.submission.answers[question.id] ?? [[]] : [[]];
  const strokes = pages[pageIndex] ?? [];

  // Replay reveals one stroke at a time
  useEffect(() => {
    if (replayCount === null) return undefined;
    if (replayCount >= strokes.length) {
      setReplayCount(null);
      return undefined;
    }
    const id = setTimeout(() => setReplayCount((c) => c + 1), REPLAY_STEP_MS);
    return () => clearTimeout(id);
  }, [replayCount, strokes.length]);

  if (error) {
    return (
      <Alert tone="error">
        {error} <Link to="/examiner/queue">Back to the marking queue</Link>
      </Alert>
    );
  }
  if (!data) return <Loading>Loading script…</Loading>;

  const { submission, exam, candidateCode, rollId, studentName } = data;
  const total = exam.questions.reduce((s, q) => s + q.maxMarks, 0);
  const awarded = Object.values(submission.marks).reduce((s, m) => s + m, 0);
  const allMarked = exam.questions.every((q) => submission.marks[q.id] !== undefined);

  const goTo = (qi) => {
    setQIndex(qi);
    setPageIndex(0);
    setReplayCount(null);
  };

  const applySubmission = (updated) => setData((d) => ({ ...d, submission: { ...d.submission, ...updated } }));

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <Link to="/examiner/queue" className="st-back"><ArrowLeft size={16} aria-hidden="true" /> Marking queue</Link>
        {submission.status === 'marked' && (
          <Link className="btn btn-primary btn-sm" to={`/examiner/script/${submission.id}/final`}>Go to final check</Link>
        )}
      </div>
      {submission.status === 'final' && (
        <div style={{ margin: '12px 0' }}><Alert tone="info">This script is final and locked. Marks can no longer be changed.</Alert></div>
      )}

      <div className="page-head">
        <div>
          <div className="eyebrow">{exam.course} · {exam.title}</div>
          <h1 className="page-title mono" style={{ fontSize: 22 }}>{candidateCode}</h1>
          <p className="page-sub">Submitted {formatDateTime(submission.submittedAt)}</p>
          {rollId ? (
            <p className="page-sub"><strong>{studentName} · Roll ID {rollId}</strong> · revealed because this script is fully marked</p>
          ) : (
            <p className="page-sub muted">Candidate identity is hidden until all questions are marked.</p>
          )}
        </div>
        <div className="page-actions">
          <ScriptStatus status={submission.status} />
          <div className="stat" style={{ padding: '8px 14px', boxShadow: 'none' }}>
            <div>
              <div className="stat-label">Total</div>
              <div className="stat-value" style={{ fontSize: 18 }}>{awarded} / {total}</div>
            </div>
          </div>
        </div>
      </div>

      {allMarked && (
        <Alert tone="success" icon={CheckCircle2}>
          Every question is marked. The result is now released to the student.
        </Alert>
      )}
      <div style={{ height: 16 }} />

      <div className="split">
        <div style={{ minWidth: 0 }}>
          <nav className="q-strip" aria-label="Questions">
            {exam.questions.map((q, i) => {
              const marked = submission.marks[q.id] !== undefined;
              return (
                <button key={q.id} className={`q-chip ${i === qIndex ? 'on' : ''}`} aria-current={i === qIndex ? 'true' : undefined} onClick={() => goTo(i)}>
                  <span>Q{i + 1}</span>
                  <span className="q-chip-state">
                    {marked ? <><CheckCircle2 size={13} aria-hidden="true" /> {submission.marks[q.id]}/{q.maxMarks}</> : <>{q.maxMarks} marks</>}
                  </span>
                </button>
              );
            })}
          </nav>

          <Card title={`Q${qIndex + 1}. ${question.title || (question.options ? 'Multiple choice' : 'Written answer')}`} subtitle={`${question.maxMarks} marks`} actions={
            !question.options && (
              <Button variant="secondary" size="sm" icon={Play} onClick={() => setReplayCount(0)} disabled={!strokes.length || replayCount !== null}>
                Replay writing
              </Button>
            )
          }>
            <p className="quote" style={{ marginBottom: 16 }}>{question.text}</p>
            {question.options ? (
              <>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap' }}>
                  <span className="muted" style={{ fontSize: 13 }}>
                    {submission.choices?.[question.id] === undefined
                      ? 'Candidate did not select an option.'
                      : submission.choices[question.id] === question.correctIndex
                      ? 'Candidate selected the correct option.'
                      : 'Candidate selected an incorrect option.'}
                  </span>
                  {submission.marks[question.id] !== undefined && (
                    <Badge tone={submission.marks[question.id] === question.maxMarks ? 'green' : 'red'}>
                      Auto-marked: {submission.marks[question.id]} / {question.maxMarks}
                    </Badge>
                  )}
                </div>
                <div className="mcq-list" style={{ marginBottom: 4 }} aria-label="Candidate's choice">
                  {question.options.map((o, oi) => {
                    const chosen = submission.choices?.[question.id] === oi;
                    const correct = question.correctIndex === oi;
                    return (
                      <div key={o.id ?? oi} className={`mcq-option ${chosen ? 'selected' : ''} ${correct ? 'correct' : ''}`}>
                        <span className="mcq-letter">{String.fromCharCode(65 + oi)}</span>
                        <span style={{ flex: 1 }}>{o.text}</span>
                        <span className="muted" style={{ fontSize: 12 }}>
                          {chosen ? 'Candidate chose this' : ''}{chosen && correct ? ' · ' : ''}{correct ? 'Correct answer' : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                  <div className="muted" style={{ fontSize: 13 }}>Page {pageIndex + 1} of {pages.length}</div>
                  <div className="row">
                    <Button variant="secondary" size="sm" onClick={() => { setPageIndex((p) => p - 1); setReplayCount(null); }} disabled={pageIndex === 0}>Previous page</Button>
                    <Button variant="secondary" size="sm" onClick={() => { setPageIndex((p) => p + 1); setReplayCount(null); }} disabled={pageIndex >= pages.length - 1}>Next page</Button>
                  </div>
                </div>

                <div className="sheet ruled">
                  <HandwritingCanvas
                    key={`${question.id}-${pageIndex}`}
                    strokes={strokes}
                    readOnly
                    visibleCount={replayCount ?? strokes.length}
                  />
                </div>
                {!strokes.length && <p className="muted" style={{ fontSize: 13 }}>The student did not write on this page.</p>}
              </>
            )}
          </Card>
        </div>

        <aside className="stack">
          {!question.options && (
            <AiPanel
              key={question.id}
              submissionId={submission.id}
              examinerId={user.id}
              question={question}
              review={submission.aiReview[question.id]}
              onUpdated={(review) => applySubmission({ aiReview: { ...submission.aiReview, [question.id]: review } })}
            />
          )}
          <MarkForm
            key={`mark-${question.id}`}
            examinerId={user.id}
            submission={submission}
            question={question}
            onSaved={() => getScriptForExaminer(user.id, submissionId).then(setData)}
          />
        </aside>
      </div>
    </>
  );
}

function AiPanel({ submissionId, examinerId, question, review, onUpdated }) {
  const [editing, setEditing] = useState(null); // { concept, note }
  const [error, setError] = useState('');

  if (!review) {
    return (
      <Card title="AI assistance" subtitle="Suggestions only">
        <p className="muted" style={{ margin: 0 }}>No AI output is available for this question.</p>
      </Card>
    );
  }

  const decide = async (concept, state, note = '') => {
    setError('');
    try {
      const updated = await setAiDecision(examinerId, submissionId, question.id, concept, { state, note });
      onUpdated(updated);
      setEditing(null);
    } catch (e) {
      setError(e.message);
    }
  };

  const concepts = [...new Set([...review.found, ...review.missing, ...question.keywords])];
  const pct = Math.round(review.confidence * 100);
  const level = review.confidence >= 0.8 ? 'high' : review.confidence >= LOW_CONFIDENCE ? 'mid' : 'low';

  return (
    <Card title="AI assistance" subtitle="Suggestions only. Final marks are yours.">
      {error && <Alert tone="error">{error}</Alert>}
      {review.status === 'low_confidence' ? (
        <Alert tone="warning" icon={AlertTriangle}>
          Recognition confidence is {pct}%, which is below the {Math.round(LOW_CONFIDENCE * 100)}% threshold. Only the original handwriting is shown for this answer.
        </Alert>
      ) : (
        <div className="stack">
          <div>
            <div className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}>
              <span className="field-label">Recognition confidence</span>
              <span className="mono">{pct}%</span>
            </div>
            <div className={`meter ${level}`} role="meter" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100" aria-label="Recognition confidence">
              <span style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div>
            <div className="field-label" style={{ marginBottom: 6 }}>Recognised text</div>
            <p className="quote">{review.recognisedText}</p>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Suggestion from the recognition service. Verify against the original.</div>
          </div>

          <div className="row" style={{ fontSize: 13 }}>
            <span className="field-label">Relevance to question:</span>
            <Badge tone={review.relevance === 'high' ? 'green' : review.relevance === 'partial' ? 'amber' : 'red'}>
              {review.relevance}
            </Badge>
          </div>
        </div>
      )}

      {review.status === 'ready' && concepts.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div className="field-label" style={{ marginBottom: 4 }}>Expected concepts</div>
          {concepts.map((concept) => {
            const found = review.found.includes(concept);
            const decision = review.decisions[concept];
            const isEditing = editing?.concept === concept;
            return (
              <div key={concept} className="concept">
                <div className="concept-head">
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{concept}</span>
                  {found ? <Badge tone="green" icon={CheckCircle2}>Found</Badge> : <Badge tone="neutral" icon={ThumbsDown}>Not found</Badge>}
                </div>
                {decision && !isEditing && (
                  <div className="muted" style={{ fontSize: 13 }}>
                    {decision.state === 'accepted' && 'Accepted by examiner'}
                    {decision.state === 'ignored' && 'Ignored by examiner'}
                    {decision.state === 'edited' && <>Edited: {decision.note || 'no note'}</>}
                  </div>
                )}
                {isEditing ? (
                  <div className="stack">
                    <Field label="Your note for this concept">
                      <textarea className="textarea note-input" rows={2} value={editing.note} onChange={(e) => setEditing({ concept, note: e.target.value })} />
                    </Field>
                    <div className="row">
                      <Button size="sm" onClick={() => decide(concept, 'edited', editing.note)}>Save note</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div className="concept-actions">
                    <Button size="sm" variant={decision?.state === 'accepted' ? 'primary' : 'secondary'} onClick={() => decide(concept, 'accepted')}>Accept</Button>
                    <Button size="sm" variant="secondary" onClick={() => setEditing({ concept, note: decision?.note ?? '' })}>Edit</Button>
                    <Button size="sm" variant={decision?.state === 'ignored' ? 'primary' : 'ghost'} onClick={() => decide(concept, 'ignored')}>Ignore</Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function MarkForm({ examinerId, submission, question, onSaved }) {
  const hasRubric = question.rubric?.length > 0;
  const [rubricIds, setRubricIds] = useState(submission.rubric[question.id] ?? []);
  const [marks, setMarks] = useState(submission.marks[question.id] ?? '');
  const [feedback, setFeedback] = useState(submission.feedback[question.id] ?? '');
  const [message, setMessage] = useState(null);

  const rubricTotal = rubricIds.reduce((s, id) => s + (question.rubric.find((r) => r.id === id)?.points ?? 0), 0);

  const toggle = (id) => setRubricIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const save = async (e) => {
    e.preventDefault();
    setMessage(null);
    try {
      const updated = await saveMarks(examinerId, submission.id, question.id, { marks, feedback, rubricIds });
      onSaved(updated);
      setMessage({ tone: 'success', text: `Marks saved for ${question.title}.` });
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    }
  };

  return (
    <Card title="Marks and feedback" subtitle="Only the examiner sets marks.">
      <form className="stack" onSubmit={save}>
        {hasRubric ? (
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend className="field-label" style={{ marginBottom: 8 }}>Rubric</legend>
            <div className="check-list">
              {question.rubric.map((r) => (
                <label key={r.id} className="check" style={{ alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={rubricIds.includes(r.id)} onChange={() => toggle(r.id)} />
                  <span style={{ flex: 1 }}>{r.text}</span>
                  <span className="mono muted" style={{ fontSize: 13 }}>{r.points}</span>
                </label>
              ))}
            </div>
            <div className={`rubric-total ${rubricTotal > question.maxMarks ? 'bad' : ''}`} style={{ marginTop: 10 }}>
              Total for this question: {rubricTotal} / {question.maxMarks}
            </div>
          </fieldset>
        ) : (
          <Field label={`Marks (out of ${question.maxMarks})`} required>
            <input type="number" min="0" max={question.maxMarks} step="0.5" value={marks} onChange={(e) => setMarks(e.target.value)} required />
          </Field>
        )}

        <Field label="Feedback for the student" hint="Visible to the student once results are released.">
          <textarea className="textarea" rows={4} value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={2000} />
        </Field>

        {message && <Alert tone={message.tone === 'success' ? 'success' : 'error'}>{message.text}</Alert>}

        <Button type="submit" icon={CheckCircle2}>Save marks</Button>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>AI suggestions never change marks automatically.</p>
      </form>
    </Card>
  );
}

