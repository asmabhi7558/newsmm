const mongoose = require('mongoose');

// Mirrors the ORDERS array in my-orders.html and home.html exactly:
// {id, date, svc, plat, link, qty, start, remain, status, cost}
//
// Status values from filter pills in my-orders.html:
//   'pending' | 'in_progress' | 'completed' | 'cancelled'
// Badge map in home.html renderRecent():
//   completed → b-green, in_progress → b-blue, pending → b-yellow, cancelled → b-red

const orderSchema = new mongoose.Schema({
  // Numeric order ID — displayed as #1039, #1040 etc
  id: { type: Number, unique: true },

  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

  // Snapshot fields (stored so UI doesn't need to re-join service)
  svc:  { type: String, required: true },   // service name
  plat: { type: String, required: true },   // platform display label e.g. "📸 Instagram"
  link: { type: String, required: true },   // user-entered URL

  qty:    { type: Number, required: true },  // ordered quantity
  start:  { type: Number, default: 0 },      // start count (set by admin)
  remain: { type: Number, required: true },  // remaining (= qty initially)

  // status values must match pills: 'pending','in_progress','completed','cancelled'
  status: {
    type: String,
    enum: ['pending', 'in_progress', 'completed', 'cancelled'],
    default: 'pending',
  },

  cost: { type: Number, required: true },   // charge in USD

  // Internal reference to Service doc
  serviceRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
}, { timestamps: true });

// Auto-increment numeric id (starts at 1039 to match demo)
orderSchema.pre('validate', async function (next) {
  if (!this.isNew) return next();
  const last = await mongoose.model('Order').findOne().sort({ id: -1 });
  this.id = last ? last.id + 1 : 1039;
  next();
});

// Virtual: formatted date string "Apr 24, 2026" — as shown in my-orders table
orderSchema.virtual('date').get(function () {
  return this.createdAt
    ? this.createdAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : '';
});

orderSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Order', orderSchema);