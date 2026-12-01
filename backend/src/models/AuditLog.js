import mongoose from 'mongoose';

const { Schema } = mongoose;

const auditSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    action: { type: String, required: true },
    details: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

auditSchema.index({ at: -1 });

// The audit trail is append-only: nothing may change or delete an entry
const blocked = ['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace', 'replaceOne', 'deleteOne', 'deleteMany'];
for (const hook of blocked) {
  auditSchema.pre(hook, function () {
    throw new Error('The audit log is append-only');
  });
}

export const AuditLog = mongoose.model('AuditLog', auditSchema);
