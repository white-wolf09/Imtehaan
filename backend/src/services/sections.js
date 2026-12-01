// Section import: one file, one row per student. Writes are bulk upserts, so re-importing the same file is safe.
import { Section } from '../models/Section.js';
import { User } from '../models/User.js';
import { Enrollment } from '../models/Enrollment.js';
import { parseSectionRows } from '../lib/sectionRows.js';
import { badRequest } from '../lib/errors.js';
import { audit } from './audit.js';
import { defaultHashFor } from './passwords.js';
import { atomically } from './transactions.js';

export async function importSections(adminId, rows) {
  const parsed = parseSectionRows(rows);
  if (parsed.errors.length) {
    const err = badRequest(parsed.errors[0].message);
    err.errors = parsed.errors;
    throw err;
  }
  if (parsed.students.length === 0) throw badRequest('The file has no students');

  const passwordHash = await defaultHashFor('student');

  return atomically(async (session) => {
    // 1. Sections: create missing ones, add any new courses to existing ones
    const sectionRes = await Section.bulkWrite(
      parsed.sections.map((sec) => ({
        updateOne: {
          filter: { nameKey: sec.nameKey },
          upsert: true,
          update: {
            $setOnInsert: { name: sec.name, nameKey: sec.nameKey, program: sec.program, semester: sec.semester },
            $addToSet: { courses: { $each: sec.courses } },
          },
        },
      })),
      { session, ordered: false }
    );

    // 2. Students: one upsert per roll number (the file may list a student once)
    const byRoll = new Map(parsed.students.map((s) => [s.rollNo, s]));
    const userRes = await User.bulkWrite(
      [...byRoll.values()].map((s) => {
        const set = { name: s.name };
        if (s.program) set.programme = s.program;
        return {
          updateOne: {
            filter: { studentId: s.rollNo },
            upsert: true,
            update: {
              $set: set,
              $setOnInsert: { role: 'student', email: s.email, studentId: s.rollNo, passwordHash, mustChangePassword: true, active: true },
            },
          },
        };
      }),
      { session, ordered: false }
    );

    // 3. Enrollments: connect each student to each section in the file
    const [sectionDocs, studentDocs] = await Promise.all([
      Section.find({ nameKey: { $in: parsed.sections.map((s) => s.nameKey) } }).select('nameKey').session(session).lean(),
      User.find({ studentId: { $in: [...byRoll.keys()] } }).select('studentId').session(session).lean(),
    ]);
    const sectionId = new Map(sectionDocs.map((s) => [s.nameKey, s._id]));
    const studentId = new Map(studentDocs.map((u) => [u.studentId, u._id]));

    const enrollRes = await Enrollment.bulkWrite(
      parsed.students.map((s) => ({
        updateOne: {
          filter: { section: sectionId.get(s.section.toUpperCase()), student: studentId.get(s.rollNo) },
          upsert: true,
          update: { $setOnInsert: { section: sectionId.get(s.section.toUpperCase()), student: studentId.get(s.rollNo) } },
        },
      })),
      { session, ordered: false }
    );

    const result = {
      sectionsCreated: sectionRes.upsertedCount,
      sectionsInFile: parsed.sections.length,
      studentsCreated: userRes.upsertedCount,
      studentsAdded: enrollRes.upsertedCount,
    };
    await audit(adminId, 'sections_import', `${result.sectionsCreated} new sections, ${result.studentsCreated} new students, ${result.studentsAdded} placed in sections`, session);
    return result;
  });
}
