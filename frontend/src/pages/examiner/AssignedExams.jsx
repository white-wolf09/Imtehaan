import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Plus, UploadCloud } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { listExaminerExams, publishExam } from '../../api/examApi.js';
import { PageHeader, Card, Badge, Empty, Loading, Alert, Button } from '../../components/ui.jsx';
import { formatDateTime } from '../../lib/format.js';

const STATUS = {
  draft: { label: 'Draft', tone: 'neutral' },
  published: { label: 'Published', tone: 'green' },
};

export default function AssignedExams() {
  const { user } = useAuth();
  const [exams, setExams] = useState(null);
  const [error, setError] = useState('');

  const load = () => listExaminerExams(user.id).then(setExams);
  useEffect(() => {
    load();
  }, [user.id]);

  const act = async (fn) => {
    setError('');
    try {
      await fn();
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  if (!exams) return <Loading>Loading exams…</Loading>;

  return (
    <>
      <PageHeader
        eyebrow="Examiner"
        title="Assigned exams"
        subtitle="Exams you created. Set the time and students, then publish."
        actions={<Link className="btn btn-primary btn-md" to="/examiner/exams/new"><Plus size={16} aria-hidden="true" /> New exam</Link>}
      />
      {error && <div style={{ marginBottom: 16 }}><Alert tone="error">{error}</Alert></div>}

      <Card>
        {exams.length === 0 ? (
          <Empty icon={BookOpen} title="No exams yet">Create your first quiz, midterm or final to get started.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Exam</th>
                  <th scope="col">Type</th>
                  <th scope="col">Sections</th>
                  <th scope="col">Window</th>
                  <th scope="col" className="num">Marks</th>
                  <th scope="col">Scripts</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {exams.map((e) => {
                  const st = STATUS[e.status] ?? STATUS.draft;
                  const editable = e.status === 'draft';
                  const secNames = (e.sections ?? []).map((s) => s.name);
                  return (
                    <tr key={e.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{e.title}</div>
                        <div className="muted" style={{ fontSize: 13 }}>{e.course} · {e.questions.length} questions · {e.template === 'mcq' ? 'MCQ' : 'Written'}</div>
                      </td>
                      <td>{e.kind === 'quiz' ? 'Quiz' : e.kind === 'midterm' ? 'Midterm' : 'Final'}</td>
                      <td style={{ fontSize: 13 }}>{secNames.length ? secNames.join(', ') : <span className="muted">—</span>}</td>
                      <td style={{ fontSize: 13 }}>{formatDateTime(e.startsAt)}<br /><span className="muted">to {formatDateTime(e.endsAt)}</span></td>
                      <td className="num">{e.totalMarks}</td>
                      <td style={{ fontSize: 13 }}>{e.scriptCount}</td>
                      <td><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div className="row" style={{ justifyContent: 'flex-end' }}>
                          {editable && <Link className="btn btn-secondary btn-sm" to={`/examiner/exams/${e.id}/edit`}>Edit</Link>}
                          {editable && (
                            <Button size="sm" icon={UploadCloud} onClick={() => act(() => publishExam(user.id, e.id))}>Publish</Button>
                          )}
                          {!editable && (
                            <Link className="btn btn-secondary btn-sm" to={`/examiner/queue?examId=${e.id}`}>Check scripts</Link>
                          )}
                        </div>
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
