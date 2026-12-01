import crypto from 'node:crypto';
import mongoose from 'mongoose';

export const newId = () => new mongoose.Types.ObjectId();
export const isObjectId = (value) => mongoose.isValidObjectId(value) && /^[a-f0-9]{24}$/i.test(String(value));
export const idOf = (value) => (value === null || value === undefined ? value : String(value));

// Anonymous candidate code shown to examiners, e.g. CND-4821
export const candidateCode = () => `CND-${1000 + crypto.randomInt(9000)}`;

// Audit reference printed on the final submission receipt
export const auditRef = () => `MK-${new Date().getFullYear()}-${String(crypto.randomInt(100000)).padStart(5, '0')}`;
