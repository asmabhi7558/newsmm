const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  txnId: { type: String, unique: true },

  user:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

  // 'deposit' = add funds request; 'deduction' = order charge; 'refund' = order cancelled
  type:   { type: String, enum: ['deposit', 'deduction', 'refund'], required: true },

  amount: { type: Number, required: true },

  balanceBefore: { type: Number },
  balanceAfter:  { type: Number },

  // Payment method — from add-funds page
  // Maps to the payment method options shown on add-funds.html
  method: {
    type: String,
    enum: ['UPI', 'PayPal', 'Stripe', 'Crypto', 'Bank Transfer', 'System'],
    default: 'System',
  },

  // Reference entered by user (UTR/transaction ID)
  reference: { type: String },

  // Proof of payment (screenshot URL or note)
  proof: { type: String },

  // 'pending' = awaiting admin approval; 'approved'; 'rejected'
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
  },

  note:       { type: String },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

  // Linked order ID (for deductions)
  orderId: { type: Number },
}, { timestamps: true });

transactionSchema.pre('validate', function (next) {
  if (!this.txnId) {
    this.txnId = 'TXN' + Date.now() + Math.floor(Math.random() * 9999);
  }
  next();
});

module.exports = mongoose.model('Transaction', transactionSchema);