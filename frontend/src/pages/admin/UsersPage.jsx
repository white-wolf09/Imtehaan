import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { addUser, listUsers, listSectionsAdmin, setStudentSection, setUserActive } from '../../api/examApi.js';
import { PageHeader, Card, Field, Button, Alert, Badge, Loading } from '../../components/ui.jsx';

const ROLE_LABEL = { student: 'Student', examiner: 'Examiner', admin: 'Administrator' };
const EMPTY = { name: '', email: '', role: 'student', studentId: '', sectionId: '' };

export default function UsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState(null);
  const [sections, setSections] = useState([]);

  const load = () => {
    listUsers(user.id).then(setUsers);
    listSectionsAdmin(user.id).then(setSections);
  };
  useEffect(() => {
    load();
  }, [user.id]);

  const changeSection = async (u, sectionId) => {
    setMessage(null);
    try {
      await setStudentSection(user.id, u.id, sectionId);
      setMessage({ tone: 'success', text: `${u.name} moved to the new section.` });
      load();
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    }
  };

  if (!users) return <Loading>Loading users…</Loading>;

  const create = async (e) => {
    e.preventDefault();
    setMessage(null);
    try {
      const created = await addUser(user.id, form);
      setMessage({ tone: 'success', text: `${created.name} was added as ${ROLE_LABEL[created.role].toLowerCase()}.` });
      setForm(EMPTY);
      load();
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    }
  };

  const toggle = async (u) => {
    setMessage(null);
    try {
      await setUserActive(user.id, u.id, u.active === false);
      load();
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    }
  };

  return (
    <>
      <PageHeader title="Users" subtitle="Students, examiners and administrators. Passwords are set by the system and never shown here." />

      {message && <div style={{ marginBottom: 16 }}><Alert tone={message.tone}>{message.text}</Alert></div>}

      <Card title="Add a user">
        <form className="form-grid" onSubmit={create}>
          <Field label="Full name" required>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Email" required>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Role" required>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="student">Student</option>
              <option value="examiner">Examiner</option>
              <option value="admin">Administrator</option>
            </select>
          </Field>
          <Field label="Roll number" hint="Required for students" required={form.role === 'student'}>
            <input value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} disabled={form.role !== 'student'} />
          </Field>
          <Field label="Section" hint={sections.length ? 'Required for students' : 'Import a sections file first'} required={form.role === 'student'}>
            <select value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: e.target.value })} disabled={form.role !== 'student'}>
              <option value="">Choose a section</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}{s.program ? ` · ${s.program}` : ''}</option>
              ))}
            </select>
          </Field>
          <div className="span-2 form-actions">
            <Button type="submit" icon={UserPlus}>Add user</Button>
          </div>
        </form>
      </Card>

      <Card>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Role</th>
                <th scope="col">Roll no.</th>
                <th scope="col">Section</th>
                <th scope="col">Account</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontWeight: 600 }}>{u.name}{u.title ? <span className="muted"> · {u.title}</span> : null}</td>
                  <td>{u.email}</td>
                  <td>{ROLE_LABEL[u.role]}</td>
                  <td className="mono">{u.studentId ?? '—'}</td>
                  <td>
                    {u.role !== 'student' ? (
                      <span className="muted">—</span>
                    ) : (
                      <div className="stack" style={{ gap: 4 }}>
                        <div>{u.sectionNames.length ? u.sectionNames.join(', ') : <span className="muted">No section</span>}</div>
                        <select
                          aria-label={`Change section for ${u.name}`}
                          value={u.sectionIds[0] ?? ''}
                          onChange={(e) => e.target.value && changeSection(u, e.target.value)}
                          style={{ fontSize: 13 }}
                        >
                          <option value="">Move to…</option>
                          {sections.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </td>
                  <td>{u.active === false ? <Badge tone="red">Disabled</Badge> : <Badge tone="green">Active</Badge>}</td>
                  <td style={{ textAlign: 'right' }}>
                    <Button variant="secondary" size="sm" onClick={() => toggle(u)} disabled={u.id === user.id}>
                      {u.active === false ? 'Enable' : 'Disable'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
