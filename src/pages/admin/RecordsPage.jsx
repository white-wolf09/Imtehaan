import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { listRecords } from '../../api/examApi.js';
import { PageHeader, Card, Button, Badge, Empty, Loading, Field } from '../../components/ui.jsx';
import { downloadCsv, formatDateTime } from '../../lib/format.js';

export default function RecordsPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [examFilter, setExamFilter] = useState('all');

  useEffect(() => {
    listRecords(user.id).then(setRows);
  }, [user.id]);

  const exams = useMemo(() => (rows ? [...new Set(rows.map((r) => r.examTitle))] : []), [rows]);
  if (!rows) return <Loading>Loading records…</Loading>;

  const shown = rows.filter((r) => examFilter === 'all' || r.examTitle === examFilter);

  const exportCsv = () => {
    const header = ['Candidate code', 'Student name', 'Student ID', 'Course', 'Exam', 'Submitted', 'Status', 'Total', 'Possible'];
    const body = shown.map((r) => [
      r.candidateCode, r.studentName, r.studentId, r.course, r.examTitle,
      r.submittedAt, r.status, r.awarded, r.possible,
    ]);
    downloadCsv(`inkora-marks-${examFilter === 'all' ? 'all' : examFilter.replace(/\W+/g, '-').toLowerCase()}.csv`, [header, ...body]);
  };

  return (
    <>
      <PageHeader
        title="Records and export"
        subtitle="Final marks and submission records. This view shows student identities, so it is restricted to administrators."
        actions={<Button icon={Download} onClick={exportCsv} disabled={shown.length === 0}>Export CSV</Button>}
      />

      <Card>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <Field label="Exam">
            <select className="select" value={examFilter} onChange={(e) => setExamFilter(e.target.value)}>
              <option value="all">All exams</option>
              {exams.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </Field>
        </div>

        {shown.length === 0 ? (
          <Empty title="No submitted scripts yet">Records appear here after students submit.</Empty>
        ) : (
          <div className="table-wrap" style={{ marginTop: 16 }}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Candidate</th>
                  <th scope="col">Student</th>
                  <th scope="col">Exam</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.candidateCode + r.examTitle}>
                    <td className="mono">{r.candidateCode}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.studentName}</div>
                      <div className="muted mono" style={{ fontSize: 13 }}>{r.studentId}</div>
                    </td>
                    <td>{r.examTitle}</td>
                    <td>{formatDateTime(r.submittedAt)}</td>
                    <td>{r.status === 'marked' ? <Badge tone="green">Marked</Badge> : <Badge tone="amber">Awaiting marks</Badge>}</td>
                    <td className="num">{r.status === 'marked' ? `${r.awarded} / ${r.possible}` : '—'}</td>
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
