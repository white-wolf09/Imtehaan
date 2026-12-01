import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { listExamsAdmin } from '../../api/examApi.js';
import { PageHeader, Badge, Card, Empty, Loading } from '../../components/ui.jsx';
import { formatDateTime } from '../../lib/format.js';

const WINDOW = {
  upcoming: { label: 'Upcoming', tone: 'blue' },
  live: { label: 'Live now', tone: 'green' },
  closed: { label: 'Closed', tone: 'neutral' },
};

// Read-only view of published exams. Admin does not publish or change exams here.
export default function ExamsList() {
  const { user } = useAuth();
  const [exams, setExams] = useState(null);

  useEffect(() => {
    listExamsAdmin(user.id).then(setExams);
  }, [user.id]);

  if (!exams) return <Loading>Loading exams…</Loading>;

  return (
    <>
      <PageHeader title="Exams" subtitle="Published exams and what is happening in them. View only." />

      <Card>
        {exams.length === 0 ? (
          <Empty icon={BookOpen} title="No published exams">
            Exams appear here once an examiner publishes them. Demo data lives in this browser only, so use the same browser for examiner and admin until the backend is connected.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Exam</th>
                  <th scope="col">Examiner</th>
                  <th scope="col">Window</th>
                  <th scope="col">Students</th>
                  <th scope="col">Scripts</th>
                  <th scope="col" className="num">Marks</th>
                  <th scope="col"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {exams.map((e) => {
                  const w = WINDOW[e.window] ?? WINDOW.closed;
                  return (
                    <tr key={e.id}>
                      <td>
                        <Link to={`/admin/exams/${e.id}`} style={{ fontWeight: 600, color: 'inherit' }}>{e.title}</Link>
                        <div className="muted" style={{ fontSize: 13 }}>
                          {e.course} · {e.kind === 'quiz' ? 'Quiz' : e.kind === 'midterm' ? 'Midterm' : 'Final'} · {e.questions.length} questions
                        </div>
                      </td>
                      <td>{e.examinerName}</td>
                      <td style={{ fontSize: 13 }}>
                        <Badge tone={w.tone}>{w.label}</Badge>
                        <div className="muted" style={{ marginTop: 4 }}>{formatDateTime(e.startsAt)} to {formatDateTime(e.endsAt)}</div>
                      </td>
                      <td>{e.studentsAssigned}</td>
                      <td style={{ fontSize: 13 }}>
                        {e.scriptsStarted} in progress · {e.scriptsSubmitted} submitted · {e.scriptsMarked} marked
                      </td>
                      <td className="num">{e.totalMarks}</td>
                      <td style={{ textAlign: 'right' }}>
                        <Link className="btn btn-secondary btn-sm" to={`/admin/exams/${e.id}`}>View</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
