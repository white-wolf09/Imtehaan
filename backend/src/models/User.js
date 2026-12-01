import mongoose from 'mongoose';

const { Schema } = mongoose;

const userSchema = new Schema(
  {
    role: { type: String, enum: ['student', 'examiner', 'admin'], required: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Roll number for students. Unique when present. Stored upper-case.
    studentId: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
    programme: { type: String, trim: true },
    title: { type: String, trim: true },
    dept: { type: String, trim: true },
    passwordHash: { type: String, required: true, select: false },
    active: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, select: false },
  },
  { timestamps: true }
);

// Role lists (examiner dropdowns, admin counts, student pickers)
userSchema.index({ role: 1, active: 1, name: 1 });

export const User = mongoose.model('User', userSchema);
