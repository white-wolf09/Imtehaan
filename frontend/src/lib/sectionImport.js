// Turns the rows of an admin's CSV or Excel file into sections and students.
// One row per student. A section can have several courses, written as "CS-214;CS-301".
//
// Columns (header names are not case sensitive):
//   section   (required)  e.g. BSSE-5A
//   roll_no   (required)  unique per student
//   name      (required)
//   courses   (optional)  course codes separated by ; or ,
//   program   (optional)
//   semester  (optional)
//   email     (optional)

export const SECTION_TEMPLATE_HEADERS = ['section', 'roll_no', 'name', 'courses', 'program', 'semester', 'email'];

const clean = (v) => String(v ?? '').trim();

// Accepts a row with any header casing and spaces replaced by underscores
// Optional columns may be missing from the file, so they default to an empty string
const OPTIONAL = ['courses', 'program', 'semester', 'email'];

function normaliseRow(raw) {
  const out = Object.fromEntries(OPTIONAL.map((k) => [k, '']));
  for (const [k, v] of Object.entries(raw)) out[clean(k).toLowerCase().replace(/\s+/g, '_')] = clean(v);
  return out;
}

export function parseSectionRows(rawRows) {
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

    const roll = row.roll_no.toUpperCase();
    if (seenRolls.has(roll)) {
      errors.push({ line, message: `Roll number ${roll} appears twice in this file` });
      return;
    }
    seenRolls.set(roll, line);

    students.push({
      line,
      section: row.section,
      rollNo: roll,
      name: row.name,
      email: row.email || `${roll.toLowerCase()}@students.inkora.test`,
      program: row.program || '',
      semester: row.semester || '',
      courses: [...new Set(row.courses.split(/[;,]/).map((c) => c.trim().toUpperCase()).filter(Boolean))],
    });
  });

  // Group the students into sections, and collect each section's courses
  const sections = new Map();
  for (const s of students) {
    const key = s.section.toUpperCase();
    if (!sections.has(key)) {
      sections.set(key, { name: s.section, program: s.program, semester: s.semester, courses: new Set(), rollNos: [] });
    }
    const sec = sections.get(key);
    if (s.program && !sec.program) sec.program = s.program;
    if (s.semester && !sec.semester) sec.semester = s.semester;
    s.courses.forEach((c) => sec.courses.add(c));
    sec.rollNos.push(s.rollNo);
  }

  return {
    students,
    sections: [...sections.values()].map((s) => ({ ...s, courses: [...s.courses].sort() })),
    errors,
  };
}

// Minimal CSV reader with support for quoted fields. Returns an array of objects keyed by header.
export function parseCsvText(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows.filter((r) => r.some((c) => clean(c)));
  if (!header) return [];
  return body.map((r) => Object.fromEntries(header.map((h, idx) => [h, r[idx] ?? ''])));
}

export function downloadTemplateCsv() {
  const blob = new Blob([SECTION_TEMPLATE_HEADERS.join(',') + '\n'], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'inkora-sections-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}
