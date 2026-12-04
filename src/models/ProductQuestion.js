'use strict';

/**
 * models/ProductQuestion.js — Product Q&A Schema & Model
 * =========================================================
 */

const mongoose = require('mongoose');

const AnswerSchema = new mongoose.Schema(
  {
    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },
    answer: {
      type:      String,
      required:  [true, 'Answer text is required.'],
      trim:      true,
      minlength: [2,    'Answer must be at least 2 characters.'],
      maxlength: [1000, 'Answer must not exceed 1000 characters.'],
    },
    isSellerAnswer: {
      type:    Boolean,
      default: false,
    },
    isVerifiedBuyer: {
      type:    Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const ProductQuestionSchema = new mongoose.Schema(
  {
    product: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Product',
      required: true,
    },

    user: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true,
    },

    question: {
      type:      String,
      required:  [true, 'Question text is required.'],
      trim:      true,
      minlength: [5,   'Question must be at least 5 characters.'],
      maxlength: [500, 'Question must not exceed 500 characters.'],
    },

    answers: {
      type:    [AnswerSchema],
      default: [],
    },

    helpfulVotes: {
      type:    [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },

    helpfulCount: {
      type:    Number,
      default: 0,
      min:     0,
    },
  },
  {
    timestamps: true,
  }
);

ProductQuestionSchema.index({ product: 1, helpfulCount: -1, createdAt: -1 });
ProductQuestionSchema.index({ user: 1, createdAt: -1 });

const ProductQuestion = mongoose.model('ProductQuestion', ProductQuestionSchema);
module.exports = ProductQuestion;
