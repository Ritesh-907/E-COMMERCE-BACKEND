'use strict';

/**
 * validators/question.validator.js — Product Q&A Validation Schemas
 * ===================================================================
 */

const Joi = require('joi');

const askQuestionSchema = Joi.object({
  question: Joi.string().trim().min(5).max(500).required().messages({
    'string.min':   'Question must be at least 5 characters.',
    'string.max':   'Question must not exceed 500 characters.',
    'any.required': 'Question text is required.',
  }),
});

const answerQuestionSchema = Joi.object({
  answer: Joi.string().trim().min(2).max(1000).required().messages({
    'string.min':   'Answer must be at least 2 characters.',
    'string.max':   'Answer must not exceed 1000 characters.',
    'any.required': 'Answer text is required.',
  }),
});

module.exports = {
  askQuestionSchema,
  answerQuestionSchema,
};
