const express = require('express');
const r = express.Router();
const c = require('../controllers/transactionController');
const { protect, adminOnly } = require('../middleware/auth');

r.post('/add-funds',              protect, c.addFundsRequest);
r.get( '/',                       protect, c.getMyTransactions);
r.get( '/admin/pending',          protect, adminOnly, c.adminGetPending);
r.put( '/admin/:txnId',           protect, adminOnly, c.adminUpdateTransaction);
r.post('/admin/manual-add',       protect, adminOnly, c.adminManualAdd);

module.exports = r;