import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Ban, Check, Clock, Cloud, FileText, Layers, ListChecks, Lock, Maximize, PenLine, Timer } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getExamForStudent } from '../../api/examApi.js';
import { enterExamFullscreen } from '../../lib/examLockdown.js';

export default function InstructionsPage() {
  const { examId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    getExamForStudent(user.id, examId)
      .then((d) => {
        if (d.submission && d.submission.status !== 'in_progress') {
          navigate(`/student/submitted/${d.submission.id}`, { replace: true });
          return;
        }
        setData(d);
      })
      .catch((e) => setError(e.message));
  }, [examId, user.id, navigate]);

  if (error) {
    return (
      <div className="st-page">
        <div className="st-error">{error} <Link to="/student">Back to dashboard</Link></div>
      </div>
    );
  }
  if (!data) return <div className="st-page"><p className="st-muted">Loading instructions…</p></div>;

  const { exam } = data;
  const totalMarks = exam.questions.reduce((s, q) => s + q.maxMarks, 0);
  const count = exam.questions.length;

  const isMcq = exam.template === 'mcq';
  const items = [
    isMcq
      ? { icon: ListChecks, text: `Answer all ${count} multiple-choice questions by selecting one option each.` }
      : { icon: PenLine, text: 'Write your answers by hand. Show all working clearly.' },
    ...(isMcq ? [] : [{ icon: Layers, text: `Answer all ${count} questions. Add pages whenever you need more space.` }]),
    { icon: Maximize, text: 'This exam opens in locked full-screen mode. Switching tabs, opening new tabs, or using other applications is not allowed.' },
    { icon: Ban, text: 'Closed-book exam. Calculators and external resources are not allowed.' },
    { icon: Cloud, text: isMcq ? 'Your choices save automatically, even if your connection drops.' : 'Your writing saves automatically, even if your connection drops.' },
    { icon: Timer, text: `The timer starts when you begin. At zero, your exam submits automatically.` },
    { icon: Lock, text: 'Submitting locks your answers. You cannot edit them afterwards.' },
  ];

  const beginExam = async () => {
    await enterExamFullscreen();
    navigate(`/student/exam/${examId}`);
  };

  return (
    <section className="st-page st-narrow">
      <Link to="/student" className="st-back"><ArrowLeft size={14} /> Dashboard</Link>

      <div className="st-steps">
        <span className="st-step done"><Check size={14} /> Device checked</span>
        <span className="st-step-line" />
        <span className="st-step active">Review instructions</span>
        <span className="st-step-line" />
        <span className="st-step">Begin exam</span>
      </div>

      <div className="st-card st-instr">
        <div className="st-label accent">{exam.course} · {exam.subject}</div>
        <h1 className="st-title">{exam.title}</h1>
        <p className="st-muted">Take a moment to read the instructions before you begin.</p>

        <div className="st-facts">
          <Fact icon={Clock} label="Duration" value={`${exam.durationMin} minutes`} />
          <Fact icon={FileText} label="Total marks" value={`${totalMarks} marks`} />
          <Fact icon={ListChecks} label="Questions" value={`${count} questions`} />
        </div>

        <h2 className="st-h2">Before you turn the page</h2>
        <ul className="st-list">
          {items.map(({ icon: Icon, text }) => (
            <li key={text}>
              <Icon size={16} />
              <span>{text}</span>
            </li>
          ))}
        </ul>

        <div className="st-instr-foot">
          <label className="st-check">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            I understand the exam instructions
          </label>
          <button className="st-btn st-btn-primary" disabled={!agreed} onClick={beginExam}>
            Begin exam <ArrowRight size={15} />
          </button>
        </div>
      </div>

      <p className="st-small muted center">Signed in as {user.name} · Student ID {user.studentId}</p>
    </section>
  );
}

function Fact({ icon: Icon, label, value }) {
  return (
    <div className="st-fact">
      <Icon size={18} />
      <div>
        <div className="st-small muted">{label}</div>
        <div className="st-fact-value">{value}</div>
      </div>
    </div>
  );
}
