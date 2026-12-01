import { NavLink, Outlet } from 'react-router-dom';
import { BarChart3, BookOpen, ClipboardCheck, FileSpreadsheet, GraduationCap, History, LayoutDashboard, LogOut, PenLine, Users, Pencil, Trophy, Settings } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { initials } from '../pages/student/utils.js';

const NAV = {
  student: [
    { to: '/student', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/student/results', label: 'My results', icon: Trophy },
    { to: '/student/practice', label: 'Practice canvas', icon: Pencil },
  ],
  examiner: [
    { to: '/examiner', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/examiner/queue', label: 'Marking queue', icon: ClipboardCheck },
    { to: '/examiner/exams', label: 'Assigned exams', icon: BookOpen },
    { to: '/examiner/settings', label: 'Settings', icon: Settings },
  ],
  admin: [
    { to: '/admin', label: 'Overview', icon: BarChart3, end: true },
    { to: '/admin/exams', label: 'Exams', icon: BookOpen },
    { to: '/admin/sections', label: 'Sections', icon: Users },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/records', label: 'Records and export', icon: FileSpreadsheet },
    { to: '/admin/audit', label: 'Audit log', icon: History },
  ],
};

const ROLE_LABEL = { student: 'Student', examiner: 'Examiner', admin: 'Administrator' };

export default function AppShell() {
  const { user, logout } = useAuth();
  const items = NAV[user.role];

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>

      <aside className="sidebar" aria-label="Main navigation">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true"><PenLine size={18} /></span>
          <div>
            <div className="brand-name">INKORA</div>
            <div className="brand-sub">Digital handwritten exams</div>
          </div>
        </div>

        <nav className="nav">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <item.icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="avatar" aria-hidden="true">{initials(user.name)}</div>
          <div className="who">
            <div className="who-name">{user.name}</div>
            <div className="who-role">{ROLE_LABEL[user.role]}{user.studentId ? ` · ${user.studentId}` : ''}</div>
          </div>
          <button className="icon-btn" onClick={logout} aria-label="Log out" title="Log out">
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <div className="topbar-org">
            <GraduationCap size={16} aria-hidden="true" />
            Riphah School of Computing &amp; Innovation · Lahore
          </div>
          <div className="topbar-role">{ROLE_LABEL[user.role]} workspace</div>
        </header>
        <main id="main" className="content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
