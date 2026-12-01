import { Router } from 'express';
import * as c from '../controllers/admin.controller.js';
import { validate } from '../middleware/validate.js';
import { importSchema, userSchema, activeSchema, sectionSchema } from '../validators.js';

const router = Router();

// Monitoring only. There is no route that creates or publishes an exam.
router.get('/stats', c.stats);
router.get('/exams', c.listExams);
router.get('/exams/:examId', c.getExam);

router.post('/sections/import', validate(importSchema), c.importSectionsFile);
router.get('/sections', c.listSections);

router.get('/users', c.listUsers);
router.post('/users', validate(userSchema), c.createUser);
router.patch('/users/:userId', validate(activeSchema), c.setActive);
router.put('/users/:userId/section', validate(sectionSchema), c.moveStudent);

router.get('/audit', c.auditTrail);
router.get('/records', c.records);

export default router;
