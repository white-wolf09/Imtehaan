import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Clock, Download, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { listScriptsForExaminer, nextUnmarkedScript } from '../../api/examApi.js';
import { PageHeader, StatCard, Tabs, ScriptStatus, Alert, Empty, Loading, Card, Button, Badge } from '../../components/ui.jsx';
import { downloadCsv, formatDateTime, percent } from '../../lib/format.js';

const MARKING_LABEL = { not_started: 'Not started', in_progress: 'In progress', marked: 'Marked' };
const AI_LABEL = { ready: 'AI ready', unavailable: 'AI unavailable' };
const ORDER = {
  assignment: { label: 'Assignment order', cmp: (a, b) => a.examTitle.localeCompare(b.examTitle) || a.candidateCode.localeCompare(b.candidateCode) },
  oldest: { label: 'Oldest submitted first', cmp: (a, b) => a.submittedAt.localeCompare(b.submittedAt) },
  code: { label: 'Candidate ID (A–Z)', cmp: (a, b) => a.candidateCode.localeCompare(b.candidateCode) },
};

export default function ExaminerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialExamId = searchParams.get('examId') || 'all';
  const initialSectionId = searchParams.get('sectionId') || 'all';
  const [rows, setRows] = useState(null);
  const [tab, setTab] = useState(() => (initialExamId !== 'all' || initialSectionId !== 'all' ? 'all' : 'awaiting'));
  const [examFilter, setExamFilter] = useState(initialExamId);
  const [sectionFilter, setSectionFilter] = useState(initialSectionId);
  const [search, setSearch] = useState('');
  const [aiFilter, setAiFilter] = useState('all');
  const [markFilter, setMarkFilter] = useState('all');
  const [order, setOrder] = useState('assignment');
  const [notice, setNotice] = useState(null);

  const load = () => listScriptsForExaminer(user.id).then(setRows);
  useEffect(() => {
    load();
  }, [user.id]);

  const examOptions = useMemo(() => {
    if (!rows) return [];
    const map = new Map();
    for (const r of rows) {
      if (!map.has(r.examId)) map.set(r.examId, { id: r.examId, title: r.examTitle, course: r.course });
    }
    return [...map.values()].sort((a, b) => a.title.localeCompare(b.title));
  }, [rows]);

  const sectionOptions = useMemo(() => {
    if (!rows) return [];
    const map = new Map();
    for (const r of rows) {
      if (examFilter !== 'all' && r.examId !== examFilter) continue;
      for (const sec of r.sections ?? []) {
        if (!map.has(sec.id)) map.set(sec.id, sec);
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, examFilter]);

  const scopedRows = useMemo(() => {
    if (!rows) return [];
    return rows
      .filter((r) => examFilter === 'all' || r.examId === examFilter)
      .filter((r) => sectionFilter === 'all' || (r.sectionIds ?? []).includes(sectionFilter));
  }, [rows, examFilter, sectionFilter]);

  const counts = useMemo(() => {
    return {
      all: scopedRows.length,
      awaiting: scopedRows.filter((r) => r.status === 'submitted').length,
      marked: scopedRows.filter((r) => r.status === 'marked').length,
      final: scopedRows.filter((r) => r.status === 'final').length,
    };
  }, [scopedRows]);

  if (!rows) return <Loading>Loading scripts…</Loading>;

  const tabMatch = (r) =>
    tab === 'all' ? true : tab === 'awaiting' ? r.status === 'submitted' : tab === 'marked' ? r.status === 'marked' : r.status === 'final';
  const shown = scopedRows
    .filter(tabMatch)
    .filter((r) => !search.trim() || r.candidateCode.toLowerCase().includes(search.trim().toLowerCase()) || (r.rollId ?? '').toLowerCase().includes(search.trim().toLowerCase()))
    .filter((r) => aiFilter === 'all' || r.aiStatus === aiFilter)
    .filter((r) => markFilter === 'all' || r.markingStatus === markFilter)
    .sort(ORDER[order].cmp);

  const exportResults = () => {
    const slug = (s) => s.replace(/\W+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    const secName = sectionOptions.find((s) => s.id === sectionFilter)?.name;
    const examTitle = examOptions.find((e) => e.id === examFilter)?.title;
    const parts = ['inkora-results'];
    if (secName) parts.push(slug(secName));
    if (examTitle) parts.push(slug(examTitle));
    if (!secName && !examTitle) parts.push('all');

    const header = [
      'Candidate code',
      'Student name',
      'Roll number',
      'Section',
      'Course',
      'Exam',
      'Type',
      'Template',
      'Submitted',
      'Status',
      'Marks awarded',
      'Total marks',
      'Percentage',
    ];
    const body = shown.map((r) => {
      const done = r.status === 'marked' || r.status === 'final';
      return [
        r.candidateCode,
        done ? r.studentName ?? '' : 'Hidden (unmarked)',
        done ? r.rollId ?? '' : 'Hidden (unmarked)',
        (r.sectionNames ?? []).join('; '),
        r.course,
        r.examTitle,
        r.kind ?? '',
        r.template === 'mcq' ? 'MCQ' : 'Written',
        r.submittedAt ? new Date(r.submittedAt).toLocaleString('en-GB') : '',
        r.status,
        done ? r.awarded : '',
        r.possible,
        done ? `${percent(r.awarded, r.possible)}%` : '',
      ];
    });
    downloadCsv(`${parts.join('-')}.csv`, [header, ...body]);
  };

  const openNext = async () => {
    setNotice(null);
    const id = await nextUnmarkedScript(user.id, null);
    if (!id) setNotice({ tone: 'info', text: 'No unmarked scripts are left in your queue.' });
    else navigate(`/examiner/script/${id}`);
  };

  return (
    <>
      <PageHeader
        eyebrow="Examiner"
        title="Marking queue"
        subtitle={`Welcome, ${user.name}. Scripts for your assigned exams appear here.`}
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={exportResults} disabled={shown.length === 0}>
              Export results
            </Button>
            <Button icon={ClipboardList} onClick={openNext}>Open next unmarked</Button>
          </>
        }
      />

      <div className="stats">
        <StatCard icon={ClipboardList} label="Awaiting marks" value={counts.awaiting} hint="Submitted scripts" />
        <StatCard icon={CheckCircle2} label="Marked" value={counts.marked} hint="Ready for final check" />
        <StatCard icon={ShieldCheck} label="Final" value={counts.final} hint="Submitted and locked" />
      </div>

      <Alert tone="info" icon={ShieldCheck}>
        Candidate identity is hidden while you mark. Each script is shown only by its candidate code.
      </Alert>
      {notice && <div style={{ marginTop: 16 }}><Alert tone={notice.tone}>{notice.text}</Alert></div>}
      <div style={{ height: 16 }} />

      <Card>
        <Tabs
          label="Filter scripts"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'awaiting', label: 'Awaiting marks', count: counts.awaiting },
            { value: 'marked', label: 'Marked', count: counts.marked },
            { value: 'final', label: 'Final', count: counts.final },
            { value: 'all', label: 'All', count: counts.all },
          ]}
        />

        <div className="form-grid" style={{ margin: '16px 0' }}>
          <label className="field">
            <span className="field-label">Exam / Quiz</span>
            <select
              value={examFilter}
              onChange={(e) => {
                setExamFilter(e.target.value);
                setSectionFilter('all');
              }}
            >
              <option value="all">All exams</option>
              {examOptions.map((ex) => (
                <option key={ex.id} value={ex.id}>{ex.course} · {ex.title}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Section</span>
            <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
              <option value="all">All sections</option>
              {sectionOptions.map((sec) => (
                <option key={sec.id} value={sec.id}>{sec.name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Search candidate or roll ID</span>
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. CND-1042 or 60112" />
          </label>
          <label className="field">
            <span className="field-label">AI status</span>
            <select value={aiFilter} onChange={(e) => setAiFilter(e.target.value)}>
              <option value="all">All</option>
              <option value="ready">{AI_LABEL.ready}</option>
              <option value="unavailable">{AI_LABEL.unavailable}</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Marking status</span>
            <select value={markFilter} onChange={(e) => setMarkFilter(e.target.value)}>
              <option value="all">All</option>
              <option value="not_started">{MARKING_LABEL.not_started}</option>
              <option value="in_progress">{MARKING_LABEL.in_progress}</option>
              <option value="marked">{MARKING_LABEL.marked}</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Sort by</span>
            <select value={order} onChange={(e) => setOrder(e.target.value)}>
              {Object.entries(ORDER).map(([value, o]) => <option key={value} value={value}>{o.label}</option>)}
            </select>
          </label>
        </div>

        {shown.length === 0 ? (
          <Empty icon={Clock} title="Nothing here yet">
            {rows.length === 0 ? 'No scripts have been submitted for your exams yet.' : 'No scripts match these filters.'}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Candidate</th>
                  <th scope="col">Section</th>
                  <th scope="col">Exam</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Progress</th>
                  <th scope="col" className="num">Score</th>
                  <th scope="col">Marking</th>
                  <th scope="col">AI</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="mono" style={{ fontWeight: 600 }}>{r.candidateCode}</div>
                      {r.rollId && <div style={{ fontSize: 13 }}>{r.studentName} · Roll ID {r.rollId}</div>}
                    </td>
                    <td>{(r.sectionNames ?? []).length ? r.sectionNames.join(', ') : <span className="muted">—</span>}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.examTitle}</div>
                      <div className="muted" style={{ fontSize: 13 }}>{r.course} · {r.template === 'mcq' ? 'MCQ' : 'Written'}</div>
                    </td>
                    <td>{formatDateTime(r.submittedAt)}</td>
                    <td style={{ minWidth: 150 }}>
                      <div className="muted" style={{ fontSize: 13, marginBottom: 4 }}>{r.markedCount} of {r.questionCount} questions marked</div>
                      <div className="progress" role="progressbar" aria-valuenow={percent(r.markedCount, r.questionCount)} aria-valuemin="0" aria-valuemax="100" aria-label="Marking progress">
                        <span style={{ width: `${percent(r.markedCount, r.questionCount)}%` }} />
                      </div>
                    </td>
                    <td className="num">
                      {(r.status === 'marked' || r.status === 'final') ? `${r.awarded} / ${r.possible}` : <span className="muted">—</span>}
                    </td>
                    <td><Badge tone={r.markingStatus === 'marked' ? 'green' : r.markingStatus === 'in_progress' ? 'blue' : 'neutral'}>{MARKING_LABEL[r.markingStatus]}</Badge></td>
                    <td><Badge tone={r.aiStatus === 'ready' ? 'blue' : 'neutral'}>{AI_LABEL[r.aiStatus]}</Badge></td>
                    <td><ScriptStatus status={r.status} /></td>
                    <td style={{ textAlign: 'right' }}>
                      <Link className="btn btn-primary btn-sm" to={`/examiner/script/${r.id}`}>
                        {r.status === 'final' ? 'View' : r.status === 'marked' ? 'Review' : 'Mark script'}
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
