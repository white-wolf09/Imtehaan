import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, CheckCircle2, Circle, Clock, Cloud, Lock, Maximize, Plus, ShieldAlert, WifiOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { startOrResumeExam, saveAnswer, saveMcqChoice, submitExam, toggleQuestionDone } from '../../api/examApi.js';
import HandwritingCanvas from '../../components/HandwritingCanvas.jsx';
import { enterExamFullscreen, exitExamFullscreen, isBlockedExamKey, isFullscreenActive } from '../../lib/examLockdown.js';
import { formatClock, questionTitle } from './utils.js';

const AUTOSAVE_MS = 10000;
const DEBOUNCE_MS = 1500;
const LOW_TIME_MS = 10 * 60 * 1000;

export default function ExamSessionPage() {
  const { examId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [exam, setExam] = useState(null);
  const [sub, setSub] = useState(null);
  const [answers, setAnswers] = useState({});
  const [done, setDone] = useState([]);
  const [choices, setChoices] = useState({});
  const [qIndex, setQIndex] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [ruled, setRuled] = useState(true);
  const [saveState, setSaveState] = useState('saved'); // saved | pending | saving | queued | failed
  const [savedAt, setSavedAt] = useState(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [reconnected, setReconnected] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());
  const [lockdownBlocked, setLockdownBlocked] = useState(() => !isFullscreenActive());
  const [lockdownReason, setLockdownReason] = useState(() =>
    isFullscreenActive() ? '' : 'Fullscreen mode is required while taking this exam or quiz.'
  );
  const [violations, setViolations] = useState(0);

  // Refs let timers and async callbacks always read the latest values
  const answersRef = useRef({});
  const dirtyRef = useRef(new Set());
  const subRef = useRef(null);
  const debounceRef = useRef(null);
  const submittingRef = useRef(false);
  const wasFullscreenRef = useRef(isFullscreenActive());
  const lastViolationAtRef = useRef(0);

  useEffect(() => {
    startOrResumeExam(user.id, examId)
      .then(({ exam: e, submission }) => {
        if (submission.status !== 'in_progress') {
          exitExamFullscreen();
          navigate(`/student/submitted/${submission.id}`, { replace: true });
          return;
        }
        setExam(e);
        setSub(submission);
        subRef.current = submission;
        answersRef.current = submission.answers;
        setAnswers(submission.answers);
        setDone(submission.doneQuestions ?? []);
        setChoices(submission.choices ?? {});
      })
      .catch((e) => setError(e.message));
  }, [examId, user.id, navigate]);

  const flush = useCallback(async () => {
    const s = subRef.current;
    if (!s || s.status !== 'in_progress' || dirtyRef.current.size === 0) return;
    if (!navigator.onLine) {
      setSaveState('queued');
      return;
    }
    const ids = [...dirtyRef.current];
    dirtyRef.current.clear();
    setSaveState('saving');
    try {
      for (const qId of ids) {
        await saveAnswer(user.id, s.id, qId, answersRef.current[qId] ?? [[]]);
      }
      setSavedAt(new Date());
      setSaveState('saved');
    } catch {
      ids.forEach((id) => dirtyRef.current.add(id));
      setSaveState('failed');
    }
  }, [user.id]);

  // Autosave every 10 seconds
  useEffect(() => {
    const id = setInterval(flush, AUTOSAVE_MS);
    return () => {
      clearInterval(id);
      clearTimeout(debounceRef.current);
    };
  }, [flush]);

  // Connection status: queue while offline, sync when back online
  useEffect(() => {
    let timer;
    const goOnline = () => {
      setOnline(true);
      setReconnected(true);
      flush();
      timer = setTimeout(() => setReconnected(false), 4000);
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      clearTimeout(timer);
    };
  }, [flush]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const locked = sub ? sub.status !== 'in_progress' : false;
  // The timer is the shorter of the full duration and the closing time.
  // A student who starts 2 minutes before close gets 2 minutes, not the full duration.
  const endsAt =
    sub && exam
      ? Math.min(Date.parse(sub.startedAt) + exam.durationMin * 60000, Date.parse(exam.endsAt))
      : null;
  const remaining = endsAt === null ? null : endsAt - now;
  const lowTime = !locked && remaining !== null && remaining > 0 && remaining <= LOW_TIME_MS;

  const doSubmit = useCallback(
    async (auto) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setReviewOpen(false);
      try {
        await flush();
        const updated = await submitExam(user.id, subRef.current.id);
        subRef.current = updated;
        await exitExamFullscreen();
        navigate(`/student/submitted/${updated.id}`, { replace: true, state: { auto } });
      } catch (e) {
        setError(e.message);
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [flush, navigate, user.id]
  );

  // Auto-submit when the timer runs out
  useEffect(() => {
    if (remaining !== null && remaining <= 0 && !locked) doSubmit(true);
  }, [remaining, locked, doSubmit]);

  // Enforce fullscreen, prevent opening new tabs/windows, and block switching applications during active exam
  useEffect(() => {
    if (!exam || !sub || locked) return undefined;

    const triggerLockdown = (reason) => {
      if (submittingRef.current) return;
      const nowMs = Date.now();
      if (nowMs - lastViolationAtRef.current >= 500) {
        lastViolationAtRef.current = nowMs;
        setViolations((v) => v + 1);
      }
      setLockdownReason(reason);
      setLockdownBlocked(true);
    };

    const onFullscreenChange = () => {
      const fs = isFullscreenActive();
      setIsFullscreen(fs);
      if (fs) {
        wasFullscreenRef.current = true;
      } else if (wasFullscreenRef.current && !submittingRef.current) {
        triggerLockdown('You exited full-screen mode. Return to full-screen to continue your exam.');
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerLockdown('Opening or switching tabs and minimizing the browser are not allowed during an exam.');
      }
    };

    const onBlur = () => {
      triggerLockdown('Focus left the exam window. Using other applications or tabs is not allowed during an exam.');
    };

    const onKeyDown = (e) => {
      if (isBlockedExamKey(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const preventAction = (e) => e.preventDefault();

    const onBeforeUnload = (e) => {
      if (!submittingRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('contextmenu', preventAction);
    window.addEventListener('copy', preventAction);
    window.addEventListener('cut', preventAction);
    window.addEventListener('paste', preventAction);
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('contextmenu', preventAction);
      window.removeEventListener('copy', preventAction);
      window.removeEventListener('cut', preventAction);
      window.removeEventListener('paste', preventAction);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [exam, sub, locked]);

  useEffect(() => () => {
    exitExamFullscreen();
  }, []);

  const resumeFullscreen = async () => {
    const ok = await enterExamFullscreen();
    if (ok || isFullscreenActive()) {
      wasFullscreenRef.current = true;
      setIsFullscreen(true);
      setLockdownBlocked(false);
      setLockdownReason('');
    } else {
      setLockdownReason('Full-screen mode is required. Please allow full-screen in your browser and click again.');
    }
  };

  if (error) {
    return (
      <div className="st-page">
        <div className="st-error">{error} <Link to="/student">Back to dashboard</Link></div>
      </div>
    );
  }
  if (!exam || !sub) return <div className="st-page"><p className="st-muted">Loading exam…</p></div>;

  const questions = exam.questions;
  const question = questions[qIndex];
  const pages = answers[question.id] ?? [[]];
  const strokes = pages[pageIndex] ?? [];
  const answeredCount = done.length;
  const unansweredNums = questions
    .map((q, i) => (done.includes(q.id) ? null : `Q${i + 1}`))
    .filter(Boolean);

  const statusOf = (q) => {
    if (done.includes(q.id)) return 'answered';
    if ((answers[q.id] ?? []).some((p) => p.length > 0)) return 'progress';
    return 'none';
  };

  const setPages = (qId, newPages) => {
    const next = { ...answersRef.current, [qId]: newPages };
    answersRef.current = next;
    setAnswers(next);
    dirtyRef.current.add(qId);
    setSaveState('pending');
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(flush, DEBOUNCE_MS);
  };

  const handleStrokes = (newStrokes) => {
    setPages(
      question.id,
      pages.map((p, i) => (i === pageIndex ? newStrokes : p))
    );
  };

  const addPage = () => {
    setPages(question.id, [...pages, []]);
    setPageIndex(pages.length);
  };

  const chooseOption = async (oi) => {
    try {
      const updated = await saveMcqChoice(user.id, sub.id, question.id, oi);
      setChoices(updated.choices);
      if (!done.includes(question.id)) {
        const marked = await toggleQuestionDone(user.id, sub.id, question.id);
        setDone(marked.doneQuestions ?? []);
      }
    } catch (e) {
      setError(e.message);
    }
  };

  const toggleDone = async () => {
    try {
      const updated = await toggleQuestionDone(user.id, sub.id, question.id);
      setDone(updated.doneQuestions ?? []);
    } catch (e) {
      setError(e.message);
    }
  };

  const topPill = {
    saved: { cls: 'st-pill-green', icon: CheckCircle2, text: 'Saved ✓' },
    pending: { cls: 'st-pill-muted', icon: Cloud, text: 'Saving…' },
    saving: { cls: 'st-pill-muted', icon: Cloud, text: 'Saving…' },
    queued: { cls: 'st-pill-amber', icon: WifiOff, text: 'Offline – queued locally' },
    failed: { cls: 'st-pill-red', icon: AlertTriangle, text: 'Not saved – retrying' },
  }[saveState];

  const footerText = {
    saved: `All strokes saved${savedAt ? ` · ${savedAt.toLocaleTimeString()}` : ''}`,
    pending: 'Saving…',
    saving: 'Saving…',
    queued: 'Locally saved · waiting to sync',
    failed: 'Save failed · retrying',
  }[saveState];

  const qTitle = questionTitle(question, qIndex);
  const isDone = done.includes(question.id);
  const TopIcon = topPill.icon;
  const needsLockdown = !locked && (!isFullscreen || lockdownBlocked);

  return (
    <section className={`ex-root ${!locked ? 'ex-locked-ui' : ''}`}>
      <div className={needsLockdown ? 'ex-obscured' : ''} aria-hidden={needsLockdown || undefined}>
      {!online && (
        <div className="ex-banner amber">
          <span><WifiOff size={15} /> You're offline. Your writing is safely queued and will sync automatically.</span>
          <span>Stored on this device</span>
        </div>
      )}
      {online && reconnected && (
        <div className="ex-banner green">
          <span><CheckCircle2 size={15} /> You're back online. All queued writing has been synced.</span>
          <span>Synced just now</span>
        </div>
      )}
      {lowTime && (
        <div className="ex-banner amber">
          <span><AlertTriangle size={15} /> Less than 10 minutes left. Review your answers before the exam submits automatically.</span>
        </div>
      )}

      <header className="ex-top">
        <div className="ex-title">
          <span className="st-logo small"><PenMark /></span>
          <div>
            <div className="ex-title-main">{exam.title}</div>
            <div className="st-small muted">{exam.course} · {user.name}</div>
          </div>
        </div>

        <div className={`ex-timer ${lowTime ? 'low' : ''}`}>
          <Clock size={16} />
          <strong>{remaining === null ? '--:--:--' : formatClock(remaining)}</strong>
          <small>remaining</small>
        </div>

        <div className="ex-top-right">
          {isFullscreen && !needsLockdown && (
            <span className="st-pill st-pill-green"><Lock size={12} /> Fullscreen locked</span>
          )}
          <span className={`st-pill ${topPill.cls}`}><TopIcon size={13} /> {topPill.text}</span>
          <button className="st-btn st-btn-primary" onClick={() => setReviewOpen(true)} disabled={locked || submitting}>
            Submit exam
          </button>
        </div>
      </header>

      <div className="ex-body">
        <aside className="ex-aside">
          <div>
            <div className="ex-aside-head">
              <span className="st-label strong">Questions</span>
            </div>
            <div className="st-small muted">{answeredCount} of {questions.length} answered</div>
          </div>

          <div className="ex-progress">
            {questions.map((q) => (
              <span key={q.id} className={done.includes(q.id) ? 'on' : ''} />
            ))}
          </div>

          <div className="ex-qlist">
            {questions.map((q, i) => {
              const s = statusOf(q);
              return (
                <button
                  key={q.id}
                  className={`ex-qitem ${i === qIndex ? 'active' : ''}`}
                  onClick={() => {
                    setQIndex(i);
                    setPageIndex(0);
                  }}
                >
                  <span className="ex-qnum">Q{i + 1}</span>
                  <span className="ex-qmeta">
                    <span className={`ex-qstate ${s}`}>
                      {s === 'answered' ? <CheckCircle2 size={13} /> : s === 'progress' ? <Clock size={13} /> : <Circle size={13} />}
                      {s === 'answered' ? 'Answered' : s === 'progress' ? 'In progress' : 'Not started'}
                    </span>
                    <span className="st-small muted">{q.maxMarks} marks</span>
                  </span>
                  {i === qIndex && <ChevronRight size={14} className="ex-chev" />}
                </button>
              );
            })}
          </div>

          <div className="ex-qcard">
            <div className="ex-qcard-head">
              <span className="st-label accent">Question {qIndex + 1} · {question.options ? 'Multiple choice' : 'Written answer'}</span>
              <span className="st-small muted">{question.maxMarks} marks</span>
            </div>
            <div className="ex-qcard-title">{qTitle}</div>
            <p className="ex-qcard-text">{question.text}</p>
            {question.note && <p className="st-small muted">{question.note}</p>}
          </div>

          <button
            className={`st-btn wide ${isDone ? 'st-btn-done' : 'st-btn-outline'}`}
            onClick={toggleDone}
            disabled={locked}
          >
            <CheckCircle2 size={16} /> {isDone ? 'Marked as answered' : 'Mark as answered'}
          </button>
          <p className="st-small muted center">You can return to any question.</p>
        </aside>

        <main className="ex-main">
          {question.options ? (
            <div className="mcq-panel">
              <div className="st-label accent" style={{ marginBottom: 6 }}>Choose one answer</div>
              <p className="st-small muted" style={{ marginBottom: 12 }}>Your choice saves automatically and marks this question as answered.</p>
              <div className="mcq-list" role="radiogroup" aria-label="Options">
                {question.options.map((o, oi) => {
                  const picked = choices[question.id] === oi;
                  return (
                    <button
                      key={o.id ?? oi}
                      type="button"
                      role="radio"
                      aria-checked={picked}
                      className={`mcq-option mcq-option-lg ${picked ? 'selected' : ''}`}
                      onClick={() => chooseOption(oi)}
                      disabled={locked}
                    >
                      <span className="mcq-letter">{String.fromCharCode(65 + oi)}</span>
                      <span>{o.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
          <div className="ex-main-top">
            <div className="st-small muted">
              Question {qIndex + 1} <span className="sep">/</span> {question.options ? 'Scratch paper (not marked)' : 'Your answer sheet'}
            </div>
            <div className="seg">
              <button className={ruled ? 'on' : ''} onClick={() => setRuled(true)}>Ruled</button>
              <button className={!ruled ? 'on' : ''} onClick={() => setRuled(false)}>Blank</button>
            </div>
          </div>

          <div className={`sheet ${ruled ? 'ruled' : ''}`}>
            <p className="st-small muted" style={{ margin: '0 0 8px' }}>
              {question.options
                ? 'Use this sheet for rough working only. Your selected option above is what gets marked.'
                : 'Write your full answer by hand on this sheet. Use Add page if you need more space.'}
            </p>
            <div className="sheet-head">
              <span>Q{qIndex + 1} · {qTitle.toUpperCase()}</span>
              <span>{user.studentId}</span>
            </div>

            <HandwritingCanvas
              key={`${question.id}-${pageIndex}`}
              strokes={strokes}
              onStrokesChange={handleStrokes}
              readOnly={locked}
            />

            <div className="sheet-foot">
              <div className="pager">
                <button onClick={() => setPageIndex((p) => p - 1)} disabled={pageIndex === 0} aria-label="Previous page">
                  <ChevronLeft size={16} />
                </button>
                <span>Page {pageIndex + 1} of {pages.length}</span>
                <button
                  onClick={() => setPageIndex((p) => p + 1)}
                  disabled={pageIndex >= pages.length - 1}
                  aria-label="Next page"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <span className={`st-small ${saveState === 'queued' || saveState === 'failed' ? 'warn' : 'muted'}`}>
                {footerText}
              </span>
              {!locked && (
                <button className="st-link" onClick={addPage}>
                  <Plus size={14} /> Add page
                </button>
              )}
            </div>
          </div>

            </>
          )}
        </main>
      </div>

      </div>

      {needsLockdown && (
        <div className="ex-lockdown-overlay" role="dialog" aria-modal="true" aria-labelledby="lockdown-title">
          <div className="ex-lockdown-card">
            <div className="ex-lockdown-icon" aria-hidden="true">
              {violations > 0 ? <ShieldAlert size={28} /> : <Maximize size={28} />}
            </div>
            <h2 id="lockdown-title">
              {violations > 0 ? 'Exam Lockdown Warning' : 'Full-Screen Exam Mode'}
            </h2>
            <p className="st-muted">
              {lockdownReason || 'This exam must remain in full-screen mode. Opening new tabs or using other applications is blocked.'}
            </p>
            {violations > 0 && (
              <div className="ex-lockdown-warn">
                <AlertTriangle size={15} />
                <span>Lockdown alerts recorded in this session: <strong>{violations}</strong></span>
              </div>
            )}
            <div className="ex-lockdown-meta">
              <span>Time remaining: <strong>{remaining === null ? '--:--:--' : formatClock(remaining)}</strong></span>
            </div>
            <button type="button" className="st-btn st-btn-primary wide" onClick={resumeFullscreen}>
              <Maximize size={16} /> Enter Full-Screen &amp; Continue Exam
            </button>
          </div>
        </div>
      )}

      {reviewOpen && (
        <div className="st-modal-backdrop" onClick={() => setReviewOpen(false)}>
          <div className="st-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Ready to submit?</h3>
            <p className="st-muted">{exam.course} · {exam.title}</p>
            <div className="st-stats">
              <div>
                <span className="st-small muted">Answered</span>
                <strong>{answeredCount} of {questions.length}</strong>
              </div>
              <div>
                <span className="st-small muted">Unanswered</span>
                <strong>{questions.length - answeredCount}</strong>
              </div>
            </div>
            <p className="st-small">
              {unansweredNums.length > 0
                ? `${unansweredNums.join(', ')} ${unansweredNums.length === 1 ? 'is' : 'are'} not marked as answered. You can go back to finish, or submit your current answers.`
                : 'Every question is marked as answered.'}
            </p>
            <p className="st-small muted">Submission locks editing. You won't be able to change your answers after you submit.</p>
            <div className="st-modal-actions">
              <button className="st-btn st-btn-outline" onClick={() => setReviewOpen(false)}>Go back</button>
              <button className="st-btn st-btn-primary" onClick={() => doSubmit(false)} disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit and lock'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function PenMark() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z" /><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" /></svg>;
}
