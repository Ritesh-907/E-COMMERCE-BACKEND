'use strict';

const StoreAccount = require('../models/StoreAccount');
const StoreAccountTransaction = require('../models/StoreAccountTransaction');
const AppError = require('../utils/AppError');

const DEFAULT_ACCOUNTS = [
  {
    key: 'main',
    name: 'Main Operating Account',
    description: 'Primary store treasury; default funding source in production.',
  },
  {
    key: 'promotions',
    name: 'Promotions & Gift Cards',
    description: 'Dedicated budget for admin-issued gift cards and promo credits.',
  },
  {
    key: 'payouts',
    name: 'Seller Payouts Reserve',
    description: 'Funds reserved and disbursed for marketplace seller payouts.',
  },
  {
    key: 'refunds',
    name: 'Refunds & Returns',
    description: 'Tracks order and RMA refund disbursements.',
  },
  {
    key: 'tax_reserve',
    name: 'Tax Reserve',
    description: 'Tracks regional tax collected on paid orders.',
  },
];

const round2 = (n) => Math.round(Number(n) * 100) / 100;

async function ensureDefaultAccounts() {
  await Promise.all(
    DEFAULT_ACCOUNTS.map((acc) =>
      StoreAccount.updateOne(
        { key: acc.key },
        { $setOnInsert: { ...acc, balance: 0, currency: 'usd', isActive: true } },
        { upsert: true }
      )
    )
  );
}

async function listAccounts() {
  await ensureDefaultAccounts();
  return StoreAccount.find().sort({ key: 1 }).lean();
}

async function depositToAccount({ key, amount, description = '', performedBy = null, source = 'deposit' }) {
  await ensureDefaultAccounts();
  const cleanAmount = round2(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new AppError('Deposit amount must be positive.', 400);
  }

  const account = await StoreAccount.findOneAndUpdate(
    { key, isActive: true },
    { $inc: { balance: cleanAmount } },
    { new: true }
  );
  if (!account) {
    throw new AppError(`Store account "${key}" not found or inactive.`, 404);
  }

  const tx = await StoreAccountTransaction.create({
    account: account._id,
    accountKey: account.key,
    type: 'credit',
    amount: cleanAmount,
    balanceAfter: round2(account.balance),
    source,
    description: description || `Deposit to ${account.name}`,
    performedBy,
  });

  return { account, transaction: tx };
}

async function debitAccount({ key = 'main', amount, source = 'manual', referenceId = null, description = '', performedBy = null }) {
  await ensureDefaultAccounts();
  const cleanAmount = round2(amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new AppError('Debit amount must be positive.', 400);
  }

  const account = await StoreAccount.findOneAndUpdate(
    { key, isActive: true, balance: { $gte: cleanAmount } },
    { $inc: { balance: -cleanAmount } },
    { new: true }
  );

  if (!account) {
    throw new AppError(
      `Insufficient balance in store account "${key}" (requires $${cleanAmount.toFixed(2)}).`,
      400
    );
  }

  const tx = await StoreAccountTransaction.create({
    account: account._id,
    accountKey: account.key,
    type: 'debit',
    amount: cleanAmount,
    balanceAfter: round2(account.balance),
    source,
    referenceId,
    description: description || `Debit from ${account.name}`,
    performedBy,
  });

  return { account, transaction: tx };
}

async function transferBetweenAccounts({ fromKey, toKey, amount, description = '', performedBy = null }) {
  if (fromKey === toKey) {
    throw new AppError('Source and destination store accounts must be different.', 400);
  }
  const cleanAmount = round2(amount);
  const { account: fromAccount } = await debitAccount({
    key: fromKey,
    amount: cleanAmount,
    source: 'transfer_out',
    referenceId: toKey,
    description: description || `Transfer to ${toKey}`,
    performedBy,
  });

  const { account: toAccount } = await depositToAccount({
    key: toKey,
    amount: cleanAmount,
    source: 'transfer_in',
    description: description || `Transfer from ${fromKey}`,
    performedBy,
  });

  return { fromAccount, toAccount, amount: cleanAmount };
}

/**
 * In production (NODE_ENV === 'production'), atomically deducts from the specified
 * store account (default 'main'). In development, allows unlimited issuance without deduction.
 */
async function fundAdminIssuance({ fundingAccount = 'main', amount, source, referenceId, description, performedBy }) {
  if (process.env.NODE_ENV !== 'production') {
    return { deducted: false, mode: 'development', fundingAccount };
  }
  const result = await debitAccount({
    key: fundingAccount || 'main',
    amount,
    source,
    referenceId,
    description,
    performedBy,
  });
  return { deducted: true, mode: 'production', fundingAccount: result.account.key, account: result.account };
}

module.exports = {
  ensureDefaultAccounts,
  listAccounts,
  depositToAccount,
  debitAccount,
  transferBetweenAccounts,
  fundAdminIssuance,
};
