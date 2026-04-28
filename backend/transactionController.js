const Transaction = require('../models/Transaction');
const User        = require('../models/User');

// ─── POST /api/transactions/add-funds ────────────────────────────────────────
// Called by add-funds.html when user submits a deposit request
// Body: { amount, method, reference, proof }
exports.addFundsRequest = async (req, res) => {
  try {
    const { amount, method, reference, proof } = req.body;
    const amt = parseFloat(amount);

    if (!amt || amt <= 0) {
      return res.status(400).json({ success: false, message: 'Enter a valid amount.' });
    }
    if (amt < 1) {
      return res.status(400).json({ success: false, message: 'Minimum deposit is $1.00.' });
    }

    const user = await User.findById(req.user._id);

    const txn = await Transaction.create({
      user:          user._id,
      type:          'deposit',
      amount:        amt,
      balanceBefore: user.balance,
      balanceAfter:  user.balance, // updated when approved
      method:        method || 'UPI',
      reference:     reference || '',
      proof:         proof || '',
      status:        'pending',
    });

    res.status(201).json({
      success: true,
      message: 'Deposit request submitted. Balance will be updated after admin approval.',
      txnId:   txn.txnId,
      amount:  amt,
      status:  'pending',
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── GET /api/transactions ────────────────────────────────────────────────────
// Returns user's own transaction history
// Used by add-funds.html history section and profile page
exports.getMyTransactions = async (req, res) => {
  try {
    const { type, page = 1, limit = 20 } = req.query;
    const filter = { user: req.user._id };
    if (type && type !== 'all') filter.type = type;

    const total = await Transaction.countDocuments(filter);
    const txns  = await Transaction.find(filter)
      .sort({ createdAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit))
      .select('-user -__v');

    res.json({ success: true, transactions: txns, total });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── ADMIN: GET /api/transactions/admin/pending ───────────────────────────────
exports.adminGetPending = async (req, res) => {
  try {
    const txns = await Transaction.find({ type: 'deposit', status: 'pending' })
      .populate('user', 'username email balance')
      .sort({ createdAt: -1 });
    res.json({ success: true, transactions: txns });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── ADMIN: PUT /api/transactions/admin/:txnId ───────────────────────────────
// Approve or reject a deposit request
// Body: { status: 'approved' | 'rejected', note }
exports.adminUpdateTransaction = async (req, res) => {
  try {
    const { status, note } = req.body;
    const txn = await Transaction.findOne({ txnId: req.params.txnId });

    if (!txn) return res.status(404).json({ success: false, message: 'Transaction not found.' });
    if (txn.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Already processed.' });
    }

    if (status === 'approved') {
      const user = await User.findById(txn.user);
      const balanceBefore = user.balance;
      user.balance = parseFloat((user.balance + txn.amount).toFixed(4));
      await user.save();

      txn.balanceBefore = balanceBefore;
      txn.balanceAfter  = user.balance;
      txn.status        = 'approved';
      txn.approvedBy    = req.user._id;
      txn.note          = note || 'Approved';
    } else {
      txn.status = 'rejected';
      txn.note   = note || 'Rejected';
    }

    await txn.save();
    res.json({ success: true, message: `Deposit ${status}.`, transaction: txn });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── ADMIN: POST /api/transactions/admin/manual-add ──────────────────────────
// Manually credit balance to a user
exports.adminManualAdd = async (req, res) => {
  try {
    const { userId, amount, note } = req.body;
    const amt = parseFloat(amount);
    if (!userId || !amt || amt <= 0) {
      return res.status(400).json({ success: false, message: 'userId and valid amount required.' });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

    const balanceBefore = user.balance;
    user.balance = parseFloat((user.balance + amt).toFixed(4));
    await user.save();

    await Transaction.create({
      user: user._id, type: 'deposit',
      amount: amt, balanceBefore, balanceAfter: user.balance,
      method: 'System', status: 'approved',
      note: note || 'Manual credit by admin', approvedBy: req.user._id,
    });

    res.json({ success: true, message: `$${amt} added to ${user.username}`, newBalance: user.balance });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};