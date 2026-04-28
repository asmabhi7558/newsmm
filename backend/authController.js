const crypto    = require('crypto');
const User      = require('../models/User');
const { generateToken } = require('../middleware/auth');
const nodemailer = require('nodemailer');

// ─── Email helper ─────────────────────────────────────────────────────────────
const sendEmail = async ({ to, subject, html }) => {
  const t = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT),
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });
  await t.sendMail({ from: process.env.EMAIL_FROM, to, subject, html });
};

// ─── Helper: build user payload for frontend ──────────────────────────────────
// Matches what the dashboard pages expect:
//   username  → sidebar uname, avatar initials
//   firstName → "Welcome back, John 👋"
//   balance   → topbar chip, stat card, sidebar footer, order summary
//   role      → show admin link etc
const userPayload = (u) => ({
  id:        u._id,
  username:  u.username,
  firstName: u.firstName,
  lastName:  u.lastName,
  fullName:  u.fullName,
  initials:  u.initials,
  email:     u.email,
  balance:   u.balance,
  totalSpent:u.totalSpent,
  role:      u.role,
});

// ─── POST /api/auth/register ─────────────────────────────────────────────────
// Form fields: fname, lname, uname, email, password, confirm-pw, referralSource
exports.register = async (req, res) => {
  try {
    const { fname, lname, uname, email, password, referralSource } = req.body;

    if (!fname || !lname || !uname || !email || !password) {
      return res.status(400).json({ success: false, message: 'Please fill in all required fields.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters.' });
    }

    const exists = await User.findOne({ $or: [{ email: email.toLowerCase() }, { username: uname.toLowerCase() }] });
    if (exists) {
      const field = exists.email === email.toLowerCase() ? 'Email' : 'Username';
      return res.status(400).json({ success: false, message: `${field} is already registered.` });
    }

    const user = await User.create({
      firstName: fname.trim(),
      lastName:  lname.trim(),
      username:  uname.trim().toLowerCase(),
      email:     email.trim().toLowerCase(),
      password,
      referralSource: referralSource || '',
    });

    const token = generateToken(user._id);

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      token,
      user: userPayload(user),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── POST /api/auth/login ────────────────────────────────────────────────────
// Form fields: email, password
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please fill in all fields.' });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
    if (!user || !(await user.matchPassword(password))) {
      // Matches error-msg text in login.html
      return res.status(401).json({ success: false, message: 'Invalid email or password. Please try again.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Your account has been suspended. Contact support.' });
    }

    const token = generateToken(user._id);
    res.json({ success: true, message: 'Login successful', token, user: userPayload(user) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── GET /api/auth/me ────────────────────────────────────────────────────────
// Returns fresh user data — called on every dashboard page load to hydrate:
//   tb-bal, sb-bal, bal-stat, s-bal (balance displays)
//   uname (sidebar username), uav (initials), welcome message
exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    res.json({ success: true, user: userPayload(user) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── PUT /api/auth/update-email ──────────────────────────────────────────────
// Profile page: change email — requires current password confirmation
exports.updateEmail = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'New email and current password are required.' });
    }
    const user = await User.findById(req.user._id).select('+password');
    if (!(await user.matchPassword(password))) {
      return res.status(401).json({ success: false, message: 'Incorrect password.' });
    }
    const taken = await User.findOne({ email: email.toLowerCase(), _id: { $ne: user._id } });
    if (taken) return res.status(400).json({ success: false, message: 'That email is already in use.' });

    user.email = email.toLowerCase().trim();
    await user.save();
    res.json({ success: true, message: 'Email updated successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── PUT /api/auth/change-password ──────────────────────────────────────────
// Profile page: reset password section
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'All fields are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'New password must be at least 8 characters.' });
    }
    const user = await User.findById(req.user._id).select('+password');
    if (!(await user.matchPassword(currentPassword))) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }
    user.password = newPassword;
    await user.save();
    res.json({ success: true, message: 'Password changed successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── POST /api/auth/forgot-password ─────────────────────────────────────────
// Login page: "Forgot password?" link
exports.forgotPassword = async (req, res) => {
  try {
    const user = await User.findOne({ email: req.body.email?.toLowerCase() });
    // Always return same message — don't reveal if email exists
    const msg = 'If that email is registered, a reset link has been sent.';

    if (!user) return res.json({ success: true, message: msg });

    const rawToken   = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken  = crypto.createHash('sha256').update(rawToken).digest('hex');
    user.resetPasswordExpire = Date.now() + 30 * 60 * 1000; // 30 min
    await user.save({ validateBeforeSave: false });

    const resetUrl = `${process.env.CLIENT_URL}/reset-password.html?token=${rawToken}`;

    try {
      await sendEmail({
        to: user.email,
        subject: 'PulseBoost — Password Reset',
        html: `
          <div style="font-family:'DM Sans',Arial,sans-serif;max-width:560px;margin:auto;
                      background:#07080c;color:#eceef8;padding:40px;border-radius:16px">
            <div style="font-size:22px;font-weight:700;margin-bottom:6px">
              Pulse<span style="color:#7aaeff">Boost</span>
            </div>
            <h2 style="font-size:20px;margin:24px 0 10px">Reset your password</h2>
            <p style="color:#9499b8;line-height:1.6">Hi ${user.firstName}, click the button below to set a new password. This link expires in 30 minutes.</p>
            <a href="${resetUrl}"
               style="display:inline-block;margin:28px 0;padding:13px 32px;
                      background:#4f8fff;color:white;border-radius:9px;
                      font-weight:600;text-decoration:none">
              Reset Password →
            </a>
            <p style="color:#555a7a;font-size:13px">If you didn't request this, you can safely ignore this email.</p>
          </div>`,
      });
    } catch {
      user.resetPasswordToken  = undefined;
      user.resetPasswordExpire = undefined;
      await user.save({ validateBeforeSave: false });
      return res.status(500).json({ success: false, message: 'Email could not be sent. Try again.' });
    }

    res.json({ success: true, message: msg });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── PUT /api/auth/reset-password/:token ─────────────────────────────────────
exports.resetPassword = async (req, res) => {
  try {
    const hashed = crypto.createHash('sha256').update(req.params.token).digest('hex');
    const user   = await User.findOne({
      resetPasswordToken:  hashed,
      resetPasswordExpire: { $gt: Date.now() },
    });
    if (!user) return res.status(400).json({ success: false, message: 'Reset link is invalid or has expired.' });

    user.password            = req.body.password;
    user.resetPasswordToken  = undefined;
    user.resetPasswordExpire = undefined;
    await user.save();
    res.json({ success: true, message: 'Password reset! You can now sign in.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};