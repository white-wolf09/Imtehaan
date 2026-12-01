import { useAuth } from '../../context/AuthContext.jsx';
import { PageHeader, Card } from '../../components/ui.jsx';

export default function ExaminerSettings() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader eyebrow="Examiner" title="Settings" subtitle="Your account details." />
      <Card title="Account">
        <div className="form-grid">
          <div><div className="field-label">Name</div><div>{user.name}</div></div>
          <div><div className="field-label">Email</div><div>{user.email}</div></div>
          <div><div className="field-label">Role</div><div>Examiner</div></div>
        </div>
      </Card>
    </>
  );
}
