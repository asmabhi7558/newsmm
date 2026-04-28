const express = require('express');
const r = express.Router();
const User  = require('../models/User');
const Order = require('../models/Order');
const { protect, adminOnly } = require('../middleware/auth');

// GET /api/admin/users
r.get('/users', protect, adminOnly, async (req, res) => {
  try {
    const { search, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (search) filter.$or = [
      { username: { $regex: search, $options: 'i' } },
      { email:    { $regex: search, $options: 'i' } },
    ];
    const total = await User.countDocuments(filter);
    const users = await User.find(filter).sort({ createdAt: -1 })
      .skip((Number(page)-1)*Number(limit)).limit(Number(limit)).select('-password');
    res.json({ success: true, users, total });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// PATCH /api/admin/users/:id/toggle — suspend / reactivate
r.patch('/users/:id/toggle', protect, adminOnly, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
    if (user.role === 'admin') return res.status(403).json({ success: false, message: 'Cannot suspend admin.' });
    user.isActive = !user.isActive;
    await user.save();
    res.json({ success: true, isActive: user.isActive });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// GET /api/admin/overview — admin dashboard
r.get('/overview', protect, adminOnly, async (req, res) => {
  try {
    const [totalUsers, totalOrders, pendingOrders, revenue] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      Order.countDocuments(),
      Order.countDocuments({ status: 'pending' }),
      Order.aggregate([{ $group: { _id: null, total: { $sum: '$cost' } } }]),
    ]);
    res.json({ success: true, overview: {
      totalUsers, totalOrders, pendingOrders,
      revenue: revenue[0]?.total || 0,
    }});
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = r;