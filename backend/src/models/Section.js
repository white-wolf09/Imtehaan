import mongoose from 'mongoose';

const { Schema } = mongoose;

const sectionSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    // Upper-case name, used to find a section by name in O(1) during imports
    nameKey: { type: String, required: true, unique: true },
    program: { type: String, trim: true, default: '' },
    semester: { type: String, trim: true, default: '' },
    // One section can take several courses. Multikey index: "which sections take CS-214?"
    courses: { type: [String], default: [], index: true },
  },
  { timestamps: true }
);

export const Section = mongoose.model('Section', sectionSchema);
