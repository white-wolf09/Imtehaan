import { Fragment, useEffect, useState } from 'react';
import { Download, Upload, Users } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { importSections, listSectionsAdmin } from '../../api/examApi.js';
import { parseSectionRows, parseCsvText, downloadTemplateCsv } from '../../lib/sectionImport.js';
import { PageHeader, Card, Button, Alert, Empty, Loading, Badge } from '../../components/ui.jsx';

// Reads a CSV or Excel file into plain row objects
async function readRows(file) {
  if (/\.csv$/i.test(file.name)) return parseCsvText(await file.text());
  const data = new Uint8Array(await file.arrayBuffer());
  const wb = XLSX.read(data, { type: 'array' });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
}

export default function SectionsPage() {
  const { user } = useAuth();
  const [sections, setSections] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState({});

  const load = () => listSectionsAdmin(user.id).then(setSections);
  useEffect(() => {
    load();
  }, [user.id]);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setResult(null);
    try {
      const rows = await readRows(file);
      if (rows.length === 0) throw new Error('The file has no rows under the header');
      setPreview({ fileName: file.name, rows, ...parseSectionRows(rows) });
    } catch (err) {
      setPreview(null);
      setError(`Could not read ${file.name}: ${err.message}`);
    }
  };

  const confirmImport = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await importSections(user.id, preview);
      setResult(r);
      setPreview(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!sections) return <Loading>Loading sections…</Loading>;

  const blocked = preview && (preview.errors.length > 0 || preview.students.length === 0);

  return (
    <>
      <PageHeader
        title="Sections"
        subtitle="Import sections from a CSV or Excel file. One row per student. A section can take several courses."
        actions={
          <>
            <Button variant="secondary" icon={Download} onClick={downloadTemplateCsv}>Download template</Button>
            <label className="btn btn-primary btn-md" style={{ cursor: 'pointer' }}>
              <Upload size={16} aria-hidden="true" /> Import file
              <input type="file" accept=".csv,.xlsx,.xls" onChange={onFile} hidden />
            </label>
          </>
        }
      />

      {error && <div style={{ marginBottom: 16 }}><Alert tone="error">{error}</Alert></div>}
      {result && (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="info">
            Import done. {result.sectionsCreated} new section(s), {result.studentsCreated} new student(s), {result.studentsAdded} student(s) placed in sections.
          </Alert>
        </div>
      )}

      {preview && (
        <Card title={`Preview: ${preview.fileName}`} subtitle="Check the counts and errors before importing.">
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <div><div className="field-label">Sections</div><div>{preview.sections.length}</div></div>
            <div><div className="field-label">Students</div><div>{preview.students.length}</div></div>
            <div><div className="field-label">Rows with errors</div><div>{preview.errors.length}</div></div>
          </div>

          {preview.errors.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <Alert tone="error">
                Fix these rows in the file and upload it again. Nothing is imported until the file is clean.
                <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                  {preview.errors.map((er, i) => <li key={i}>Row {er.line}: {er.message}</li>)}
                </ul>
              </Alert>
            </div>
          )}

          {preview.sections.length > 0 && (
            <div className="table-wrap" style={{ marginBottom: 12 }}>
              <table className="table">
                <thead>
                  <tr><th scope="col">Section</th><th scope="col">Courses</th><th scope="col" className="num">Students</th></tr>
                </thead>
                <tbody>
                  {preview.sections.map((sec) => (
                    <tr key={sec.name}>
                      <td><strong>{sec.name}</strong> <span className="muted" style={{ fontSize: 13 }}>{sec.program}</span></td>
                      <td>{sec.courses.join(', ') || <span className="muted">None</span>}</td>
                      <td className="num">{sec.rollNos.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="secondary" onClick={() => setPreview(null)} disabled={busy}>Cancel</Button>
            <Button onClick={confirmImport} disabled={busy || blocked}>{busy ? 'Importing…' : 'Import'}</Button>
          </div>
        </Card>
      )}

      <Card>
        {sections.length === 0 ? (
          <Empty icon={Users} title="No sections yet">
            Download the template, fill in one row per student, then import the file.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Section</th>
                  <th scope="col">Courses</th>
                  <th scope="col">Program</th>
                  <th scope="col" className="num">Students</th>
                  <th scope="col"><span className="sr-only">Students</span></th>
                </tr>
              </thead>
              <tbody>
                {sections.map((sec) => (
                  <Fragment key={sec.id}>
                    <tr>
                      <td><strong>{sec.name}</strong></td>
                      <td>
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          {sec.courses.length ? sec.courses.map((c) => <Badge key={c} tone="blue">{c}</Badge>) : <span className="muted">None</span>}
                        </div>
                      </td>
                      <td>{sec.program}</td>
                      <td className="num">{sec.students.length}</td>
                      <td style={{ textAlign: 'right' }}>
                        <Button variant="ghost" size="sm" onClick={() => setOpen((o) => ({ ...o, [sec.id]: !o[sec.id] }))}>
                          {open[sec.id] ? 'Hide students' : 'Show students'}
                        </Button>
                      </td>
                    </tr>
                    {open[sec.id] && (
                      <tr>
                        <td colSpan={5}>
                          {sec.students.length === 0 ? (
                            <span className="muted">No students in this section.</span>
                          ) : (
                            <div className="form-grid">
                              {sec.students.map((st) => (
                                <div key={st.id} style={{ fontSize: 14 }}>
                                  {st.name} <span className="muted mono" style={{ fontSize: 13 }}>{st.studentId}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
