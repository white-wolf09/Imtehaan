import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, FileText, Lightbulb, Lock, PenLine, Radio } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { listStudentExams } from '../../api/examApi.js';
import { PageHeader, Tabs, Empty, Loading, Card } from '../../components/ui.jsx';
import { enterExamFullscreen } from '../../lib/examLockdown.js';
import { firstName, formatCountdown, formatSlot, greetingWord, todayLabel } from './utils.js';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [exams, setExams] = useState(null);
  const [tab, setTab] = useState('live');

  const load = useCallback(() => listStudentExams(user.id).then(setExams), [user.id]);

  // Reload every 30 seconds so exams move from Upcoming to Live on time
  useEffect(() => {
    load();
    const id = setInterval(load, 30000);
    return () => clearInterval(id);
  }, [load]);

  if (!exams) return <Loading>Loading your exams…</Loading>;

  const buckets = { live: [], upcoming: [], past: [] };
  for (const e of exams) {
    if (e.status === 'submitted' || e.status === 'marked' || e.status === 'final') buckets.past.push(e);
    else if (e.status === 'in_progress' || e.window === 'live') buckets.live.push(e);
    else if (e.window === 'upcoming') buckets.upcoming.push(e);
    else buckets.past.push(e);
  }

  const now = Date.now();
  const canvasSupported = typeof window !== 'undefined' && 'PointerEvent' in window;

  return (
    <>
      <PageHeader
        eyebrow={todayLabel()}
        title={`Good ${greetingWord()}, ${firstName(user.name)}`}
        subtitle="Your exams are listed here. Only exams assigned to you are shown."
      />

      <div className="split">
        <div>
          <Tabs
            label="Exam status"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'live', label: 'Live now', count: buckets.live.length },
              { value: 'upcoming', label: 'Upcoming', count: buckets.upcoming.length },
              { value: 'past', label: 'Past', count: buckets.past.length },
            ]}
          />

          {tab === 'live' &&
            (buckets.live.length === 0 ? (
              <Card><Empty icon={Clock} title="No exam is live right now">When your exam opens, it will appear here.</Empty></Card>
            ) : (
              buckets.live.map((e) => (
                <div key={e.id} className="st-card st-exam-card">
                  <div className="st-card-top">
                    <span className="st-label accent">{e.course} · {e.subject}</span>
                    <span className="st-live">Live now</span>
                  </div>
                  <h2 className="st-exam-title">{e.title}</h2>
                  <div className="st-small st-muted">{formatSlot(e.startsAt, e.endsAt)}</div>
                  <div className="st-meta">
                    <span><Clock size={15} aria-hidden="true" /> {e.durationMin} minutes</span>
                    <span><FileText size={15} aria-hidden="true" /> {e.possibleMarks} marks</span>
                    <span><Radio size={15} aria-hidden="true" /> {e.questions.length} questions</span>
                  </div>
                  <div className="st-card-foot">
                    <span className="st-small st-muted">
                      {e.status === 'in_progress' ? 'You have started this exam. Your writing is saved.' : 'Read the instructions before you begin.'}
                    </span>
                    <button
                      className="st-btn st-btn-primary"
                      onClick={async () => {
                        if (e.status === 'in_progress') {
                          await enterExamFullscreen();
                          navigate(`/student/exam/${e.id}`);
                        } else {
                          navigate(`/student/exam/${e.id}/instructions`);
                        }
                      }}
                    >
                      {e.status === 'in_progress' ? 'Resume exam' : 'Read instructions'}
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            ))}

          {tab === 'upcoming' &&
            (buckets.upcoming.length === 0 ? (
              <Card><Empty icon={Clock} title="No upcoming exams">Exams you are assigned to will show here.</Empty></Card>
            ) : (
              buckets.upcoming.map((e) => (
                <div key={e.id} className="st-card st-row-card">
                  <div>
                    <div className="st-label">{e.course} · {e.subject}</div>
                    <div className="st-row-title">{e.title}</div>
                    <div className="st-small st-muted">{formatSlot(e.startsAt, e.endsAt)} · {e.durationMin} min · {e.possibleMarks} marks</div>
                  </div>
                  <div className="st-right">
                    <button className="st-btn st-btn-disabled" disabled>
                      <Lock size={15} aria-hidden="true" /> Opens later
                    </button>
                    <span className="st-small st-muted">Opens in {formatCountdown(Date.parse(e.startsAt) - now)}</span>
                  </div>
                </div>
              ))
            ))}

          {tab === 'past' &&
            (buckets.past.length === 0 ? (
              <Card><Empty icon={FileText} title="No past exams yet">Results and receipts appear here after an exam.</Empty></Card>
            ) : (
              buckets.past.map((e) => (
                <div key={e.id} className="st-card st-row-card">
                  <div>
                    <div className="st-label">{e.course} · {e.subject}</div>
                    <div className="st-row-title">{e.title}</div>
                    <div className="st-small st-muted">
                      {(e.status === 'marked' || e.status === 'final') ? 'Result released' : e.status === 'submitted' ? 'Submitted, waiting for marks' : 'Not submitted, window closed'}
                    </div>
                  </div>
                  <div className="st-right row">
                    {(e.status === 'marked' || e.status === 'final') && (
                      <>
                        <span className="st-score">{e.awarded} / {e.possibleMarks}</span>
                        <Link className="st-btn st-btn-primary" to={`/student/result/${e.submissionId}`}>View result</Link>
                      </>
                    )}
                    {e.status === 'submitted' && (
                      <Link className="st-btn st-btn-outline" to={`/student/submitted/${e.submissionId}`}>View receipt</Link>
                    )}
                    {e.status === 'not_started' && <span className="st-pill st-pill-red">Not submitted</span>}
                  </div>
                </div>
              ))
            ))}
        </div>

        <aside className="st-side-stack">
          <Card title="Check your device" subtitle="Test your pen before the exam starts.">
            <div className="stack">
              <span className="st-device-icon" aria-hidden="true"><PenLine size={20} /></span>
              {canvasSupported && <div className="st-ok"><span className="dot" aria-hidden="true" /> This browser supports handwriting</div>}
              <p className="muted" style={{ margin: 0, fontSize: 14 }}>A quick pen test makes for a smoother exam. Practice writing is private and is not submitted.</p>
              <button className="btn btn-secondary wide" onClick={() => navigate('/student/practice')}>
                <PenLine size={16} aria-hidden="true" /> Open practice canvas
              </button>
            </div>
          </Card>

          <Card>
            <div className="st-tip-head"><Lightbulb size={16} aria-hidden="true" /> Before you begin</div>
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              Charge your device, keep your stylus nearby, and choose a quiet place. Your answers save every few seconds.
            </p>
          </Card>

          {exams.some((e) => e.status === 'marked') && (
            <Card title="Latest result">
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                Released results show your marks and the examiner&apos;s feedback for each question.
              </p>
            </Card>
          )}
        </aside>
      </div>
    </>
  );
}
