'use strict';

/**
 * routes/question.routes.js — Product Q&A Nested Routes
 * =======================================================
 * Mounted under /api/v1/products/:productId/questions
 */

const express = require('express');

const questionController = require('../controllers/question.controller');
const { protect }        = require('../middleware/auth.middleware');
const { validate }       = require('../middleware/validate.middleware');
const {
  askQuestionSchema,
  answerQuestionSchema,
} = require('../validators/question.validator');

const router = express.Router({ mergeParams: true });

router
  .route('/')
  .get(questionController.getProductQuestions)
  .post(protect, validate(askQuestionSchema), questionController.askQuestion);

router.post(
  '/:questionId/answers',
  protect,
  validate(answerQuestionSchema),
  questionController.answerQuestion
);

router.post('/:questionId/helpful', protect, questionController.toggleHelpful);
router.delete('/:questionId', protect, questionController.deleteQuestion);

module.exports = router;
