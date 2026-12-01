import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Pencil, ShieldCheck, Timer } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getExaminerDashboard } from '../../api/examApi.js';
import { PageHeader, StatCard, Card, Badge, Button, Loading } from '../../components/ui.jsx';
import { formatDateTime, formatDuration, percent } from '../../lib/format.js';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function ExaminerHome() {
  const { user } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    getExaminerDashboard(user.id).then(setData);
  }, [user.id]);

  if (!data) return <Loading>Loading your desk…</Loading>;

  const firstName = user.name.replace(/^Dr\.?\s+/, '');

  return (
    <>
      <PageHeader
        eyebrow="Your marking desk"
        title={`${greeting()}, Dr ${firstName.split(' ')[0]}.`}
        subtitle="A clear view of your exams. A focused space for every script."
        actions={
          <Link className="btn btn-primary btn-md" to={data.resume ? `/examiner/script/${data.resume.id}` : '/examiner/queue'}>
            Continue marking
          </Link>
        }
      />

      <div className="stats">
        <StatCard icon={ClipboardList} label="Scripts to mark" value={data.scriptsToMark} hint={`Across ${data.exams.length} assigned exam(s)`} />
        <StatCard icon={Pencil} label="In progress" value={data.inProgress} hint="Drafts ready to continue" />
        <StatCard icon={CheckCircle2} label="Completed" value={data.completed} hint={`${data.completedPercent}% of scripts`} />
        <StatCard icon={Timer} label="Average time per script" value={formatDuration(data.averageMs)} hint="Your current marking period" />
      </div>

      <Card title="Assigned exams" subtitle={`${data.exams.length} active`}>
        {data.exams.length === 0 ? (
          <p className="muted">No published exams yet. Exams you publish will show here.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Examination</th>
                  <th scope="col">Marking progress</th>
                  <th scope="col">Deadline</th>
                  <th scope="col"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {data.exams.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{e.title}</div>
                      <div className="muted mono" style={{ fontSize: 13 }}>{e.course}</div>
                    </td>
                    <td style={{ minWidth: 180 }}>
                      <div className="mono" style={{ fontSize: 13, marginBottom: 4 }}>{e.marked} / {e.scripts} marked</div>
                      <div className="progress" role="progressbar" aria-valuenow={percent(e.marked, e.scripts)} aria-valuemin="0" aria-valuemax="100" aria-label={`${e.title} marking progress`}>
                        <span style={{ width: `${percent(e.marked, e.scripts)}%` }} />
                      </div>
                    </td>
                    <td>
                      {formatDateTime(e.endsAt)}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Link className="btn btn-secondary btn-sm" to={`/examiner/queue?examId=${e.id}`}>Open queue</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="split" style={{ marginTop: 20 }}>
        <Card title="Pick up where you left off">
          {data.resume ? (
            <div className="stack">
              <div>
                <Badge tone="blue">In progress</Badge>
              </div>
              <div className="mono" style={{ fontWeight: 600, fontSize: 16 }}>{data.resume.candidateCode}</div>
              <div className="muted">{data.resume.examTitle} · {data.resume.markedCount} of {data.resume.questionCount} questions marked</div>
              <div>
                <Link className="btn btn-secondary btn-md" to={`/examiner/script/${data.resume.id}`}>Resume script</Link>
              </div>
            </div>
          ) : (
            <p className="muted">No script is in progress. Open the marking queue to start one.</p>
          )}
        </Card>

        <Card title="Your judgement comes first">
          <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
            Original handwriting is always the source of truth. AI offers suggestions. Only you set the marks.
          </p>
          <div style={{ marginTop: 12 }}>
            <Badge tone="green" icon={ShieldCheck}>Marks are set only by you</Badge>
          </div>
        </Card>
      </div>
    </>
  );
}
