import { z } from 'zod';

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your email or roll number').max(120),
  password: z.string().min(1, 'Enter your password').max(200),
});

// Exam bodies are checked in lib/rules.js (with the same messages the examiner sees), so this only checks the shape
export const examSchema = z.object({}).passthrough();

export const markSchema = z
  .object({
    marks: z.union([z.number(), z.string()]).optional(),
    feedback: z.string().max(2000).optional(),
    rubricIds: z.array(z.string()).max(50).optional(),
  })
  .passthrough();

export const finalSchema = z.object({ overallFeedback: z.string().max(4000).optional() }).passthrough();

export const answerSchema = z.object({ pages: z.array(z.any()).max(60) });
export const choiceSchema = z.object({ optionIndex: z.number().int().min(0).max(3) });
export const aiSchema = z.object({
  state: z.enum(['accepted', 'edited', 'ignored']),
  note: z.string().max(300).optional(),
});

export const importSchema = z.object({ rows: z.array(z.record(z.any())).max(5000) });

export const userSchema = z.object({
  name: z.string().trim().min(2, 'Enter the name').max(120),
  email: z.string().trim().email('Enter a valid email').max(160),
  role: z.enum(['student', 'examiner', 'admin']),
  studentId: z.string().max(30).optional(),
  sectionId: z.string().max(40).optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200).optional(),
});

export const activeSchema = z.object({ active: z.boolean() });
export const sectionSchema = z.object({ sectionId: z.string().min(1).max(40) });
