const express = require('express');
const r = express.Router();
const c = require('../controllers/serviceController');
const { protect, adminOnly } = require('../middleware/auth');

r.get( '/',          c.getServices);
r.get( '/:id',       c.getService);
r.post('/',          protect, adminOnly, c.createService);
r.put( '/:id',       protect, adminOnly, c.updateService);
r.patch('/:id/toggle', protect, adminOnly, c.toggleService);

module.exports = r;