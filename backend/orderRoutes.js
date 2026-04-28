const express = require('express');
const r = express.Router();
const c = require('../controllers/orderController');
const { protect, adminOnly } = require('../middleware/auth');

// User routes
r.post('/',                          protect, c.placeOrder);
r.get( '/my-orders',                 protect, c.getMyOrders);
r.get( '/dashboard-stats',           protect, c.getDashboardStats);
r.get( '/:orderId',                  protect, c.getOrder);
r.post('/:orderId/refill',           protect, c.requestRefill);

// Admin routes
r.get( '/admin/all',                 protect, adminOnly, c.adminGetAllOrders);
r.put( '/admin/:orderId/status',     protect, adminOnly, c.adminUpdateOrder);

module.exports = r;