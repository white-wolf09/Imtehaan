import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AppShell from './layouts/AppShell.jsx';
import LoginPage from './pages/LoginPage.jsx';

import DashboardPage from './pages/student/DashboardPage.jsx';
import ResultsPage from './pages/student/ResultsPage.jsx';
import PracticePage from './pages/student/PracticePage.jsx';
import InstructionsPage from './pages/student/InstructionsPage.jsx';
import ExamSessionPage from './pages/student/ExamSessionPage.jsx';
import SubmittedPage from './pages/student/SubmittedPage.jsx';
import ResultPage from './pages/student/ResultPage.jsx';

import ExaminerDashboard from './pages/examiner/ExaminerDashboard.jsx';
import ExaminerHome from './pages/examiner/ExaminerHome.jsx';
import FinalCheck from './pages/examiner/FinalCheck.jsx';
import FinalDone from './pages/examiner/FinalDone.jsx';
import AssignedExams from './pages/examiner/AssignedExams.jsx';
import ExamBuilder from './pages/examiner/ExamBuilder.jsx';
import ExaminerSettings from './pages/examiner/ExaminerSettings.jsx';
import ScriptViewer from './pages/examiner/ScriptViewer.jsx';

import AdminOverview from './pages/admin/AdminOverview.jsx';
import ExamsList from './pages/admin/ExamsList.jsx';
import UsersPage from './pages/admin/UsersPage.jsx';
import RecordsPage from './pages/admin/RecordsPage.jsx';
import AuditPage from './pages/admin/AuditPage.jsx';
import AdminExamReview from './pages/admin/AdminExamReview.jsx';
import SectionsPage from './pages/admin/SectionsPage.jsx';

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={`/${user.role}`} replace />;
}

const guard = (roles, element) => <ProtectedRoute allowedRoles={roles}>{element}</ProtectedRoute>;

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<HomeRedirect />} />

      {/* Exam session is a focused, full-screen mode without the sidebar, like a quiz in an LMS */}
      <Route path="/student/exam/:examId" element={guard(['student'], <ExamSessionPage />)} />

      <Route element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
        <Route path="/student" element={guard(['student'], <DashboardPage />)} />
        <Route path="/student/results" element={guard(['student'], <ResultsPage />)} />
        <Route path="/student/practice" element={guard(['student'], <PracticePage />)} />
        <Route path="/student/exam/:examId/instructions" element={guard(['student'], <InstructionsPage />)} />
        <Route path="/student/submitted/:submissionId" element={guard(['student'], <SubmittedPage />)} />
        <Route path="/student/result/:submissionId" element={guard(['student'], <ResultPage />)} />

        <Route path="/examiner" element={guard(['examiner'], <ExaminerHome />)} />
        <Route path="/examiner/queue" element={guard(['examiner'], <ExaminerDashboard />)} />
        <Route path="/examiner/script/:submissionId" element={guard(['examiner'], <ScriptViewer />)} />
        <Route path="/examiner/script/:submissionId/final" element={guard(['examiner'], <FinalCheck />)} />
        <Route path="/examiner/script/:submissionId/done" element={guard(['examiner'], <FinalDone />)} />
        <Route path="/examiner/exams" element={guard(['examiner'], <AssignedExams />)} />
        <Route path="/examiner/exams/new" element={guard(['examiner'], <ExamBuilder />)} />
        <Route path="/examiner/exams/:examId/edit" element={guard(['examiner'], <ExamBuilder />)} />
        <Route path="/examiner/settings" element={guard(['examiner'], <ExaminerSettings />)} />

        <Route path="/admin" element={guard(['admin'], <AdminOverview />)} />
        <Route path="/admin/exams" element={guard(['admin'], <ExamsList />)} />
        <Route path="/admin/exams/:examId" element={guard(['admin'], <AdminExamReview />)} />
        <Route path="/admin/sections" element={guard(['admin'], <SectionsPage />)} />
        <Route path="/admin/users" element={guard(['admin'], <UsersPage />)} />
        <Route path="/admin/records" element={guard(['admin'], <RecordsPage />)} />
        <Route path="/admin/audit" element={guard(['admin'], <AuditPage />)} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
