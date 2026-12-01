import { Router } from 'express';
import multer from 'multer';
import * as c from '../controllers/examiner.controller.js';
import { validate } from '../middleware/validate.js';
import { examSchema, markSchema, finalSchema, aiSchema } from '../validators.js';
import { badRequest } from '../lib/errors.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function uploadDocument(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(badRequest('Uploaded file is too large (max 15 MB)'));
    return next(badRequest(err.message || 'Could not upload file'));
  });
}

// Exams
router.get('/exams', c.listExams);
router.post('/exams', validate(examSchema), c.saveDraft);
router.post('/exams/generate', uploadDocument, c.generateQuestions);
router.get('/exams/:examId', c.getExam);
router.put('/exams/:examId', validate(examSchema), c.saveDraft);
router.post('/exams/:examId/publish', c.publish);

// Courses, sections and students for building an exam
router.get('/courses', c.courses);
router.get('/sections', c.sectionsForCourse);
router.get('/students', c.students);
router.get('/dashboard', c.dashboard);

// Scripts. "next" is declared before ":subId" so it is not read as an id.
router.get('/scripts', c.listScripts);
router.get('/scripts/next', c.nextUnmarked);
router.get('/scripts/:subId', c.getScript);
router.put('/scripts/:subId/marks/:questionId', validate(markSchema), c.saveMark);
router.post('/scripts/:subId/final', validate(finalSchema), c.finalSubmit);
router.put('/scripts/:subId/ai/:questionId/:concept', validate(aiSchema), c.aiDecision);
router.get('/results/export', c.exportResults);

export default router;
