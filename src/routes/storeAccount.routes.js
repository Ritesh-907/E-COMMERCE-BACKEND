'use strict';

const express = require('express');
const storeAccountController = require('../controllers/storeAccount.controller');
const { protect } = require('../middleware/auth.middleware');
const { authorize } = require('../middleware/authorize.middleware');

const router = express.Router();

router.use(protect, authorize('admin', 'super-admin'));

router.get('/', storeAccountController.listAccounts);
router.get('/:key/transactions', storeAccountController.getAccountTransactions);
router.post('/:key/deposit', authorize('super-admin'), storeAccountController.deposit);
router.post('/transfer', authorize('super-admin'), storeAccountController.transfer);

module.exports = router;
