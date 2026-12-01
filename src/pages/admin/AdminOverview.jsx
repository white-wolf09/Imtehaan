import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ClipboardCheck, CheckCircle2, GraduationCap, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { dashboardStats } from '../../api/examApi.js';
import { PageHeader, StatCard, Card, Loading } from '../../components/ui.jsx';
import { formatDateTime } from '../../lib/format.js';

export default function AdminOverview() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);

  useEffect(() => {
    dashboardStats(user.id).then(setStats);
  }, [user.id]);

  if (!stats) return <Loading>Loading overview…</Loading>;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Overview"
        subtitle="Exams, marking progress and recent activity for the department."
        actions={
          <Link to="/admin/exams/new" className="btn btn-primary btn-md">
            <Plus size={16} aria-hidden="true" /> New exam
          </Link>
        }
      />

      <div className="stats">
        <StatCard icon={BookOpen} label="Exams live now" value={stats.examsLive} hint={`${stats.examsTotal} exams in total`} />
        <StatCard icon={ClipboardCheck} label="Scripts awaiting marks" value={stats.scriptsAwaiting} hint="Submitted by students" />
        <StatCard icon={CheckCircle2} label="Scripts marked" value={stats.scriptsMarked} hint="Results released" />
        <StatCard icon={GraduationCap} label="Active students" value={stats.students} hint={`${stats.examiners} examiner account(s)`} />
      </div>

      <Card title="Recent activity" subtitle="Latest entries from the audit log" actions={<Link className="btn btn-ghost btn-sm" to="/admin/audit">View full log</Link>}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">User</th>
                <th scope="col">Action</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {stats.recentAudit.map((a) => (
                <tr key={a.id}>
                  <td>{formatDateTime(a.at)}</td>
                  <td>{a.userName}</td>
                  <td className="mono" style={{ fontSize: 13 }}>{a.action}</td>
                  <td className="muted">{a.details || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

    </>
  );
}
