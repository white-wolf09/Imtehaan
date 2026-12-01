import { Router } from 'express';
import * as c from '../controllers/student.controller.js';
import { validate } from '../middleware/validate.js';
import { answerSchema, choiceSchema } from '../validators.js';

const router = Router();

router.get('/exams', c.listExams);
router.get('/exams/:examId', c.getExam);
router.post('/exams/:examId/start', c.startOrResume);
router.put('/submissions/:subId/answers/:questionId', validate(answerSchema), c.saveAnswer);
router.put('/submissions/:subId/choices/:questionId', validate(choiceSchema), c.saveMcqChoice);
router.post('/submissions/:subId/questions/:questionId/toggle', c.toggleDone);
router.post('/submissions/:subId/submit', c.submit);
router.get('/submissions/:subId/receipt', c.receipt);
router.get('/submissions/:subId/result', c.result);

export default router;
