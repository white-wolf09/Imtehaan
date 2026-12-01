import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Clock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { listScriptsForExaminer } from '../../api/examApi.js';
import { PageHeader, StatCard, Tabs, ScriptStatus, Alert, Empty, Loading, Card } from '../../components/ui.jsx';
import { formatDateTime, percent } from '../../lib/format.js';

export default function ExaminerDashboard() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState('awaiting');

  useEffect(() => {
    listScriptsForExaminer(user.id).then(setRows);
  }, [user.id]);

  const counts = useMemo(() => {
    if (!rows) return { all: 0, awaiting: 0, marked: 0 };
    return {
      all: rows.length,
      awaiting: rows.filter((r) => r.status === 'submitted').length,
      marked: rows.filter((r) => r.status === 'marked').length,
    };
  }, [rows]);

  if (!rows) return <Loading>Loading scripts…</Loading>;

  const shown = rows.filter((r) => (filter === 'all' ? true : filter === 'awaiting' ? r.status === 'submitted' : r.status === 'marked'));
  const examsAssigned = new Set(rows.map((r) => r.examId)).size;

  return (
    <>
      <PageHeader eyebrow="Examiner" title="Marking queue" subtitle={`Welcome, ${user.name}. Scripts for your assigned exams appear here.`} />

      <div className="stats">
        <StatCard icon={ClipboardList} label="Awaiting marks" value={counts.awaiting} hint="Submitted scripts" />
        <StatCard icon={CheckCircle2} label="Marked" value={counts.marked} hint="Results released" />
        <StatCard icon={ShieldCheck} label="Exams with scripts" value={examsAssigned} hint="Assigned to you" />
      </div>

      <Alert tone="info" icon={ShieldCheck}>
        Candidate identity is hidden while you mark. Each script is shown only by its candidate code.
      </Alert>
      <div style={{ height: 16 }} />

      <Card>
        <Tabs
          label="Filter scripts"
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'awaiting', label: 'Awaiting marks', count: counts.awaiting },
            { value: 'marked', label: 'Marked', count: counts.marked },
            { value: 'all', label: 'All', count: counts.all },
          ]}
        />

        {shown.length === 0 ? (
          <Empty icon={Clock} title="Nothing here yet">
            {filter === 'awaiting' ? 'No scripts are waiting for marks.' : 'No scripts in this list.'}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Candidate</th>
                  <th scope="col">Exam</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Progress</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{r.candidateCode}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.examTitle}</div>
                      <div className="muted" style={{ fontSize: 13 }}>{r.course}</div>
                    </td>
                    <td>{formatDateTime(r.submittedAt)}</td>
                    <td style={{ minWidth: 150 }}>
                      <div className="muted" style={{ fontSize: 13, marginBottom: 4 }}>
                        {r.markedCount} of {r.questionCount} questions marked
                      </div>
                      <div className="progress" role="progressbar" aria-valuenow={percent(r.markedCount, r.questionCount)} aria-valuemin="0" aria-valuemax="100" aria-label="Marking progress">
                        <span style={{ width: `${percent(r.markedCount, r.questionCount)}%` }} />
                      </div>
                    </td>
                    <td><ScriptStatus status={r.status} /></td>
                    <td style={{ textAlign: 'right' }}>
                      <Link className="btn btn-primary btn-sm" to={`/examiner/script/${r.id}`}>
                        {r.status === 'marked' ? 'Review' : 'Mark script'}
                      </Link>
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
