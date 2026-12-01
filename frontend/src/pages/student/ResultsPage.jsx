import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, FileText } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { listStudentExams } from '../../api/examApi.js';
import { PageHeader, Badge, Card, Empty, Loading } from '../../components/ui.jsx';
import { formatDateTime } from '../../lib/format.js';

export default function ResultsPage() {
  const { user } = useAuth();
  const [exams, setExams] = useState(null);

  useEffect(() => {
    listStudentExams(user.id).then((list) => setExams(list.filter((e) => e.status !== 'not_started' || e.window === 'closed')));
  }, [user.id]);

  if (!exams) return <Loading>Loading results…</Loading>;

  return (
    <>
      <PageHeader title="My results" subtitle="Results are released when every question has been marked." />
      <Card>
        {exams.length === 0 ? (
          <Empty icon={FileText} title="No results yet">Once you submit an exam, it appears here.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Exam</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">Score</th>
                  <th scope="col"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {exams.map((e) => (
                  <tr key={e.id}>
                    <td>{e.course}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{e.title}</div>
                      <div className="muted" style={{ fontSize: 13 }}>{formatDateTime(e.startsAt)}</div>
                    </td>
                    <td>
                      {(e.status === 'marked' || e.status === 'final') && <Badge tone="green" icon={CheckCircle2}>Result released</Badge>}
                      {e.status === 'submitted' && <Badge tone="amber" icon={Clock}>Awaiting marks</Badge>}
                      {e.status === 'not_started' && <Badge tone="red">Not submitted</Badge>}
                    </td>
                    <td className="num">{(e.status === 'marked' || e.status === 'final') ? `${e.awarded} / ${e.possibleMarks}` : '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      {(e.status === 'marked' || e.status === 'final') && <Link className="btn btn-primary btn-sm" to={`/student/result/${e.submissionId}`}>View result</Link>}
                      {e.status === 'submitted' && <Link className="btn btn-secondary btn-sm" to={`/student/submitted/${e.submissionId}`}>Receipt</Link>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
