const Service = require('../models/Service');

// ─── GET /api/services ────────────────────────────────────────────────────────
// Used by home.html to populate the service <select> dropdowns.
// Query param ?plat=instagram  → filters by platform (matches <option value="instagram">)
// Returns array of service objects with: id, name, plat, rate, min, max, type, time, qual
exports.getServices = async (req, res) => {
  try {
    const filter = { isActive: true };
    if (req.query.plat) filter.plat = req.query.plat.toLowerCase();

    const services = await Service.find(filter)
      .sort({ plat: 1, id: 1 })
      .select('id name plat rate min max type time qual');

    res.json({ success: true, services });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── GET /api/services/:id ────────────────────────────────────────────────────
// Returns single service — used when placing order to re-validate rate/min/max server-side
exports.getService = async (req, res) => {
  try {
    const service = await Service.findOne({ id: Number(req.params.id), isActive: true })
      .select('id name plat rate min max type time qual');
    if (!service) return res.status(404).json({ success: false, message: 'Service not found.' });
    res.json({ success: true, service });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── ADMIN: POST /api/services ───────────────────────────────────────────────
exports.createService = async (req, res) => {
  try {
    const { id, name, plat, rate, min, max, type, time, qual } = req.body;
    const exists = await Service.findOne({ id: Number(id) });
    if (exists) return res.status(400).json({ success: false, message: 'Service ID already exists.' });

    const service = await Service.create({ id: Number(id), name, plat, rate, min, max, type, time, qual });
    res.status(201).json({ success: true, service });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── ADMIN: PUT /api/services/:id ────────────────────────────────────────────
exports.updateService = async (req, res) => {
  try {
    const service = await Service.findOneAndUpdate(
      { id: Number(req.params.id) },
      { $set: req.body },
      { new: true, runValidators: true }
    );
    if (!service) return res.status(404).json({ success: false, message: 'Service not found.' });
    res.json({ success: true, service });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── ADMIN: DELETE /api/services/:id ─────────────────────────────────────────
exports.toggleService = async (req, res) => {
  try {
    const service = await Service.findOne({ id: Number(req.params.id) });
    if (!service) return res.status(404).json({ success: false, message: 'Service not found.' });
    service.isActive = !service.isActive;
    await service.save();
    res.json({ success: true, isActive: service.isActive, message: `Service ${service.isActive ? 'activated' : 'deactivated'}.` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};