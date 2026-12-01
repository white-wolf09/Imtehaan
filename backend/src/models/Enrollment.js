import mongoose from 'mongoose';

const { Schema } = mongoose;

// A student belongs to a section. A student can be in more than one section (electives).
const enrollmentSchema = new Schema(
  {
    section: { type: Schema.Types.ObjectId, ref: 'Section', required: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

enrollmentSchema.index({ section: 1, student: 1 }, { unique: true });
enrollmentSchema.index({ student: 1 });

export const Enrollment = mongoose.model('Enrollment', enrollmentSchema);
