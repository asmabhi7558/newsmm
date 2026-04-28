const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  // Full name — used in "Welcome back, John 👋" and sidebar "John Doe"
  firstName:  { type: String, required: true, trim: true },
  lastName:   { type: String, required: true, trim: true },

  // username — shown as @username, used for login
  username: {
    type: String, required: true, unique: true,
    trim: true, lowercase: true,
    minlength: 3, maxlength: 30,
  },

  email: {
    type: String, required: true, unique: true,
    lowercase: true, trim: true,
    match: [/^\S+@\S+\.\S+$/, 'Invalid email'],
  },

  password: { type: String, required: true, minlength: 6, select: false },

  role: { type: String, enum: ['user', 'admin'], default: 'user' },

  // balance shown in topbar chip, sidebar footer, order summary, stat card
  balance: { type: Number, default: 0, min: 0 },

  totalSpent: { type: Number, default: 0 },

  isActive: { type: Boolean, default: true },

  // Password reset
  resetPasswordToken:  { type: String },
  resetPasswordExpire: { type: Date },

  // How did you find us? (register form optional field)
  referralSource: { type: String },
}, { timestamps: true });

// Virtual: full name for "Welcome back, John 👋"
userSchema.virtual('fullName').get(function () {
  return `${this.firstName} ${this.lastName}`;
});

// Virtual: initials for avatar ("JD")
userSchema.virtual('initials').get(function () {
  return `${this.firstName[0]}${this.lastName[0]}`.toUpperCase();
});

userSchema.set('toJSON', { virtuals: true });

// Hash password
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.matchPassword = async function (plain) {
  return bcrypt.compare(plain, this.password);
};

module.exports = mongoose.model('User', userSchema);