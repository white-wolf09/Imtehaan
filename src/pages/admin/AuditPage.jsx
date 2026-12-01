import { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { listAudit } from '../../api/examApi.js';
import { PageHeader, Card, Button, Empty, Loading, Field } from '../../components/ui.jsx';
import { downloadCsv, formatDateTime } from '../../lib/format.js';

const ACTION_LABEL = {
  login: 'Login',
  logout: 'Logout',
  exam_start: 'Exam started',
  autosave: 'Autosave',
  submit: 'Submitted',
  examiner_access: 'Examiner opened script',
  marks_entry: 'Marks entered',
  exam_create: 'Exam created',
  exam_update: 'Exam edited',
  exam_publish: 'Publish changed',
  user_create: 'User added',
  user_enable: 'User enabled',
  user_disable: 'User disabled',
};

export default function AuditPage() {
  const { user } = useAuth();
  const [entries, setEntries] = useState(null);
  const [action, setAction] = useState('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    listAudit(user.id).then(setEntries);
  }, [user.id]);

  const actions = useMemo(() => (entries ? [...new Set(entries.map((e) => e.action))] : []), [entries]);

  if (!entries) return <Loading>Loading audit log…</Loading>;

  const q = query.trim().toLowerCase();
  const shown = entries.filter(
    (e) =>
      (action === 'all' || e.action === action) &&
      (q === '' || `${e.userName} ${e.details} ${e.action}`.toLowerCase().includes(q))
  );

  const exportCsv = () => {
    downloadCsv('inkora-audit-log.csv', [
      ['Time', 'User', 'Role', 'Action', 'Details'],
      ...shown.map((e) => [e.at, e.userName, e.role, e.action, e.details]),
    ]);
  };

  return (
    <>
      <PageHeader
        title="Audit log"
        subtitle="Timestamped record of logins, exam starts, submissions, examiner access and marks entry."
        actions={<Button variant="secondary" icon={Download} onClick={exportCsv} disabled={shown.length === 0}>Export CSV</Button>}
      />

      <Card>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div className="search">
            <Field label="Search">
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <Search size={16} aria-hidden="true" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="User or details" />
              </div>
            </Field>
          </div>
          <Field label="Action">
            <select className="select" value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="all">All actions</option>
              {actions.map((a) => (
                <option key={a} value={a}>{ACTION_LABEL[a] ?? a}</option>
              ))}
            </select>
          </Field>
        </div>

        {shown.length === 0 ? (
          <Empty title="No matching entries">Try a different action or search term.</Empty>
        ) : (
          <div className="table-wrap" style={{ marginTop: 16 }}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">User</th>
                  <th scope="col">Action</th>
                  <th scope="col">Details</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(e.at)}</td>
                    <td>
                      {e.userName}
                      <div className="muted" style={{ fontSize: 12 }}>{e.role}</div>
                    </td>
                    <td>{ACTION_LABEL[e.action] ?? e.action}</td>
                    <td className="muted">{e.details || '—'}</td>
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
