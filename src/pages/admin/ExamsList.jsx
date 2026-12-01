import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { listExamsAdmin, setExamPublished } from '../../api/examApi.js';
import { PageHeader, Badge, Card, Empty, Loading, Alert, Button } from '../../components/ui.jsx';
import { formatDateTime } from '../../lib/format.js';

const WINDOW_LABEL = { upcoming: 'Upcoming', live: 'Live', closed: 'Closed' };
const WINDOW_TONE = { upcoming: 'neutral', live: 'green', closed: 'neutral' };

export default function ExamsList() {
  const { user } = useAuth();
  const [exams, setExams] = useState(null);
  const [error, setError] = useState('');

  const load = () => listExamsAdmin(user.id).then(setExams);
  useEffect(() => {
    load();
  }, [user.id]);

  const toggle = async (exam) => {
    setError('');
    try {
      await setExamPublished(user.id, exam.id, !exam.published);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  if (!exams) return <Loading>Loading exams…</Loading>;

  return (
    <>
      <PageHeader
        title="Exams"
        subtitle="Create exams, add questions and rubrics, and publish to assigned students."
        actions={<Link className="btn btn-primary btn-md" to="/admin/exams/new"><Plus size={16} aria-hidden="true" /> New exam</Link>}
      />
      {error && <Alert tone="error">{error}</Alert>}
      <div style={{ height: error ? 16 : 0 }} />

      <Card>
        {exams.length === 0 ? (
          <Empty icon={BookOpen} title="No exams yet">Create the first exam to get started.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Exam</th>
                  <th scope="col">Window</th>
                  <th scope="col">Duration</th>
                  <th scope="col">Examiner</th>
                  <th scope="col" className="num">Marks</th>
                  <th scope="col">Scripts</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {exams.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{e.title}</div>
                      <div className="muted" style={{ fontSize: 13 }}>{e.course} · {e.questions.length} questions · {e.assignedTo.length} students</div>
                    </td>
                    <td style={{ fontSize: 13 }}>
                      {formatDateTime(e.startsAt)}<br />
                      <span className="muted">to {formatDateTime(e.endsAt)}</span>
                      <div><Badge tone={WINDOW_TONE[e.window]}>{WINDOW_LABEL[e.window]}</Badge></div>
                    </td>
                    <td>{e.durationMin} min</td>
                    <td>{e.examinerName}</td>
                    <td className="num">{e.totalMarks}</td>
                    <td style={{ fontSize: 13 }}>
                      {e.submittedCount} submitted
                      {e.awaitingCount > 0 && <div className="muted">{e.awaitingCount} awaiting marks</div>}
                    </td>
                    <td>
                      <Badge tone={e.published ? 'green' : 'amber'}>{e.published ? 'Published' : 'Draft'}</Badge>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <Button variant="secondary" size="sm" onClick={() => toggle(e)}>{e.published ? 'Unpublish' : 'Publish'}</Button>
                        <Link className="btn btn-primary btn-sm" to={`/admin/exams/${e.id}`}>Edit</Link>
                      </div>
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
