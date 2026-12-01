import { Router } from 'express';
import authRoutes from './auth.routes.js';
import studentRoutes from './student.routes.js';
import examinerRoutes from './examiner.routes.js';
import adminRoutes from './admin.routes.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

// Every role area requires a valid token AND the matching role
export const routes = Router();

routes.use('/auth', authRoutes);
routes.use('/student', requireAuth, requireRole('student'), studentRoutes);
routes.use('/examiner', requireAuth, requireRole('examiner'), examinerRoutes);
routes.use('/admin', requireAuth, requireRole('admin'), adminRoutes);
