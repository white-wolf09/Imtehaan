import mongoose from 'mongoose';

const { Schema } = mongoose;

// One attempt per student per exam. Strokes and marks are keyed by question id.
const submissionSchema = new Schema(
  {
    examId: { type: Schema.Types.ObjectId, ref: 'Exam', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    candidateCode: { type: String, required: true },
    status: { type: String, enum: ['in_progress', 'submitted', 'marked', 'final'], default: 'in_progress' },
    startedAt: { type: Date, required: true },
    submittedAt: Date,
    lastSavedAt: Date,
    markingStartedAt: Date,
    finalizedAt: Date,
    auditRef: String,
    overallFeedback: { type: String, default: '' },
    answers: { type: Schema.Types.Mixed, default: {} },
    choices: { type: Schema.Types.Mixed, default: {} },
    doneQuestions: { type: [String], default: [] },
    marks: { type: Schema.Types.Mixed, default: {} },
    rubric: { type: Schema.Types.Mixed, default: {} },
    feedback: { type: Schema.Types.Mixed, default: {} },
    aiReview: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false }
);

// One attempt per student per exam; candidate codes unique within an exam
submissionSchema.index({ examId: 1, studentId: 1 }, { unique: true });
submissionSchema.index({ examId: 1, candidateCode: 1 }, { unique: true });
// Queue, dashboard and admin counts
submissionSchema.index({ examId: 1, status: 1 });
// Student's own list
submissionSchema.index({ studentId: 1, examId: 1 });

export const Submission = mongoose.model('Submission', submissionSchema);
