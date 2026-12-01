import mongoose from 'mongoose';

const { Schema } = mongoose;

const optionSchema = new Schema({ text: { type: String, required: true, trim: true } });
const rubricSchema = new Schema({ text: { type: String, required: true, trim: true }, points: { type: Number, required: true, min: 0 } });

const questionSchema = new Schema({
  title: { type: String, trim: true, default: '' },
  text: { type: String, required: true, trim: true },
  note: { type: String, trim: true, default: '' },
  maxMarks: { type: Number, required: true, min: 1 },
  keywords: { type: [String], default: [] },
  rubric: { type: [rubricSchema], default: [] },
  // Only MCQ questions have options. Left undefined for written questions.
  options: { type: [optionSchema], default: undefined },
  correctIndex: { type: Number, min: 0, max: 3 },
});

const examSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    course: { type: String, required: true, trim: true, uppercase: true },
    subject: { type: String, trim: true, default: '' },
    kind: { type: String, enum: ['quiz', 'midterm', 'final'], required: true },
    template: { type: String, enum: ['descriptive', 'mcq'], required: true },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    durationMin: { type: Number, required: true, min: 1, max: 300 },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    examinerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sectionIds: { type: [Schema.Types.ObjectId], ref: 'Section', default: [] },
    // Snapshot taken at publish time. Later section changes do not move a live exam.
    assignedStudents: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    questions: { type: [questionSchema], default: [] },
    publishedAt: { type: Date },
  },
  { timestamps: true }
);

// Examiner's own exam list, newest first
examSchema.index({ examinerId: 1, createdAt: -1 });
// Student's list: published exams assigned to them
examSchema.index({ status: 1, assignedStudents: 1, startsAt: 1 });
// Admin monitoring and dashboard: exams open right now
examSchema.index({ status: 1, endsAt: 1 });

export const Exam = mongoose.model('Exam', examSchema);
