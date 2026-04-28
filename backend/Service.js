const mongoose = require('mongoose');

// Matches the SVCS array structure in home.html exactly:
// {id, name, plat, rate, min, max, type, time, qual}
const serviceSchema = new mongoose.Schema({
  // Numeric service ID — used in order form select value
  id:   { type: Number, required: true, unique: true },

  name: { type: String, required: true, trim: true },

  // Platform key — matches <option value="instagram"> etc in home.html
  // values: 'instagram' | 'tiktok' | 'youtube' | 'twitter' | 'facebook' | 'spotify'
  plat: {
    type: String, required: true, trim: true, lowercase: true,
    enum: ['instagram', 'tiktok', 'youtube', 'twitter', 'facebook', 'spotify',
           'linkedin', 'pinterest', 'snapchat', 'telegram', 'twitch', 'other'],
  },

  // Rate per 1000 — used in cost = (qty / 1000) * rate
  rate: { type: Number, required: true, min: 0 },

  // Min/max order quantity — shown in svc-info bar
  min:  { type: Number, required: true },
  max:  { type: Number, required: true },

  // Service type label — shown in svc-info bar
  type: { type: String, required: true },

  // Estimated delivery time — shown in svc-info and summary
  time: { type: String, required: true },

  // Quality label — shown in order summary
  qual: { type: String, required: true },

  isActive: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = mongoose.model('Service', serviceSchema);