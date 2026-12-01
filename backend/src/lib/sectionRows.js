// Parses the rows of the admin's sections file (CSV or Excel, one row per student).
// Same rules as the client preview, so the server accepts only what the preview shows as valid.
import { MAX_ROWS_PER_IMPORT } from './rules.js';

const clean = (v) => String(v ?? '').trim();

// Optional columns may be missing from the file entirely, so they default to an empty string
const OPTIONAL = ['courses', 'program', 'semester', 'email'];

function normaliseRow(raw) {
  const out = Object.fromEntries(OPTIONAL.map((k) => [k, '']));
  for (const [key, value] of Object.entries(raw ?? {})) {
    out[clean(key).toLowerCase().replace(/\s+/g, '_')] = clean(value);
  }
  return out;
}

export function parseSectionRows(rawRows) {
  if (!Array.isArray(rawRows)) return { students: [], sections: [], errors: [{ line: 0, message: 'Send the file rows as a list' }] };
  if (rawRows.length > MAX_ROWS_PER_IMPORT) {
    return { students: [], sections: [], errors: [{ line: 0, message: `A file can have at most ${MAX_ROWS_PER_IMPORT} rows` }] };
  }

  const errors = [];
  const students = [];
  const seenRolls = new Map();

  rawRows.forEach((raw, i) => {
    const row = normaliseRow(raw);
    const line = i + 2; // header is line 1
    if (!row.section && !row.roll_no && !row.name) return; // blank line

    if (!row.section) errors.push({ line, message: 'Missing section name' });
    if (!row.roll_no) errors.push({ line, message: 'Missing roll number' });
    if (!row.name) errors.push({ line, message: 'Missing student name' });
    if (!row.section || !row.roll_no || !row.name) return;

    const rollNo = row.roll_no.toUpperCase();
    if (seenRolls.has(rollNo)) {
      errors.push({ line, message: `Roll number ${rollNo} appears twice in this file` });
      return;
    }
    seenRolls.set(rollNo, line);

    students.push({
      line,
      section: row.section,
      rollNo,
      name: row.name,
      email: (row.email || `${rollNo.toLowerCase()}@students.inkora.test`).toLowerCase(),
      program: row.program || '',
      semester: row.semester || '',
      courses: [...new Set(row.courses.split(/[;,]/).map((c) => c.trim().toUpperCase()).filter(Boolean))],
    });
  });

  const sections = new Map();
  for (const s of students) {
    const key = s.section.toUpperCase();
    if (!sections.has(key)) {
      sections.set(key, { name: s.section, nameKey: key, program: s.program, semester: s.semester, courses: new Set(), rollNos: [] });
    }
    const sec = sections.get(key);
    if (s.program && !sec.program) sec.program = s.program;
    if (s.semester && !sec.semester) sec.semester = s.semester;
    s.courses.forEach((c) => sec.courses.add(c));
    sec.rollNos.push(s.rollNo);
  }

  return {
    students,
    errors,
    sections: [...sections.values()].map((s) => ({ ...s, courses: [...s.courses].sort() })),
  };
}
