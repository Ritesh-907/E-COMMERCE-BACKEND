'use strict';

/**
 * controllers/question.controller.js — Product Q&A Controller
 * ==============================================================
 */

const mongoose            = require('mongoose');
const Product             = require('../models/Product');
const Order               = require('../models/Order');
const ProductQuestion     = require('../models/ProductQuestion');
const notificationService = require('../services/notification.service');
const asyncHandler        = require('../utils/asyncHandler');
const AppError            = require('../utils/AppError');
const {
  successResponse,
  createdResponse,
  paginatedResponse,
} = require('../utils/response');
const { getPaginationParams, buildPaginationMeta } = require('../utils/pagination');
const { ORDER_STATUS, NOTIFICATION_TYPE } = require('../utils/enums');

/**
 * GET /api/v1/products/:productId/questions
 */
exports.getProductQuestions = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!mongoose.isValidObjectId(productId)) {
    throw new AppError('Invalid product ID.', 400);
  }

  const { page, limit, skip } = getPaginationParams(req.query);

  const [questions, total] = await Promise.all([
    ProductQuestion.find({ product: productId })
      .sort({ helpfulCount: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('user', 'name avatar')
      .populate('answers.user', 'name avatar role')
      .lean(),
    ProductQuestion.countDocuments({ product: productId }),
  ]);

  paginatedResponse(res, questions, buildPaginationMeta(total, page, limit));
});

/**
 * POST /api/v1/products/:productId/questions
 */
exports.askQuestion = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!mongoose.isValidObjectId(productId)) {
    throw new AppError('Invalid product ID.', 400);
  }

  const product = await Product.findById(productId).select('name seller isPublished slug');
  if (!product || !product.isPublished) {
    throw new AppError('Product not found.', 404);
  }

  const question = await ProductQuestion.create({
    product:  productId,
    user:     req.user._id,
    question: req.body.question,
  });

  if (product.seller && product.seller.toString() !== req.user._id.toString()) {
    notificationService
      .createNotification({
        userId:   product.seller,
        type:     NOTIFICATION_TYPE.REVIEW,
        title:    'New Product Question',
        message:  `A shopper asked about "${product.name}": "${req.body.question.slice(0, 80)}"`,
        link:     `/products/${product.slug}`,
        metadata: { productId: product._id, questionId: question._id },
      })
      .catch(() => {});
  }

  createdResponse(res, { question }, 'Question posted successfully.');
});

/**
 * POST /api/v1/products/:productId/questions/:questionId/answers
 */
exports.answerQuestion = asyncHandler(async (req, res) => {
  const { productId, questionId } = req.params;
  if (!mongoose.isValidObjectId(productId) || !mongoose.isValidObjectId(questionId)) {
    throw new AppError('Invalid product or question ID.', 400);
  }

  const [product, question] = await Promise.all([
    Product.findById(productId).select('name seller slug'),
    ProductQuestion.findOne({ _id: questionId, product: productId }),
  ]);

  if (!product || !question) {
    throw new AppError('Product question not found.', 404);
  }

  const isSellerAnswer =
    ['admin', 'super-admin'].includes(req.user.role) ||
    (product.seller && product.seller.toString() === req.user._id.toString());

  const verifiedOrder = await Order.exists({
    user:            req.user._id,
    'items.product': productId,
    $or: [{ isPaid: true }, { orderStatus: ORDER_STATUS.DELIVERED }],
  });

  question.answers.push({
    user:            req.user._id,
    answer:          req.body.answer,
    isSellerAnswer:  Boolean(isSellerAnswer),
    isVerifiedBuyer: Boolean(verifiedOrder),
  });

  await question.save();

  if (question.user.toString() !== req.user._id.toString()) {
    notificationService
      .createNotification({
        userId:   question.user,
        type:     NOTIFICATION_TYPE.REVIEW,
        title:    'Your Question Was Answered',
        message:  `${req.user.name} answered your question on "${product.name}".`,
        link:     `/products/${product.slug}`,
        metadata: { productId: product._id, questionId: question._id },
      })
      .catch(() => {});
  }

  createdResponse(res, { question }, 'Answer added successfully.');
});

/**
 * POST /api/v1/products/:productId/questions/:questionId/helpful
 */
exports.toggleHelpful = asyncHandler(async (req, res) => {
  const { productId, questionId } = req.params;
  if (!mongoose.isValidObjectId(productId) || !mongoose.isValidObjectId(questionId)) {
    throw new AppError('Invalid product or question ID.', 400);
  }

  const question = await ProductQuestion.findOne({
    _id:     questionId,
    product: productId,
  });

  if (!question) {
    throw new AppError('Product question not found.', 404);
  }

  const userIdStr  = req.user._id.toString();
  const alreadyIdx = question.helpfulVotes.findIndex(
    (id) => id.toString() === userIdStr
  );

  if (alreadyIdx >= 0) {
    question.helpfulVotes.splice(alreadyIdx, 1);
  } else {
    question.helpfulVotes.push(req.user._id);
  }
  question.helpfulCount = question.helpfulVotes.length;

  await question.save();
  successResponse(res, {
    helpfulCount: question.helpfulCount,
    voted:        alreadyIdx < 0,
  });
});

/**
 * DELETE /api/v1/products/:productId/questions/:questionId
 */
exports.deleteQuestion = asyncHandler(async (req, res) => {
  const { productId, questionId } = req.params;
  if (!mongoose.isValidObjectId(productId) || !mongoose.isValidObjectId(questionId)) {
    throw new AppError('Invalid product or question ID.', 400);
  }

  const question = await ProductQuestion.findOne({
    _id:     questionId,
    product: productId,
  });

  if (!question) {
    throw new AppError('Product question not found.', 404);
  }

  const isOwner = question.user.toString() === req.user._id.toString();
  const isAdmin = ['admin', 'super-admin'].includes(req.user.role);
  if (!isOwner && !isAdmin) {
    throw new AppError('Not authorized to delete this question.', 403);
  }

  await question.deleteOne();
  successResponse(res, null, 'Question deleted.');
});
