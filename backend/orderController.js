const Order       = require('../models/Order');
const Service     = require('../models/Service');
const User        = require('../models/User');
const Transaction = require('../models/Transaction');

// Platform label map — matches plat display strings in my-orders.html
// e.g. "📸 Instagram" shown in orders table
const PLAT_LABEL = {
  instagram: '📸 Instagram',
  tiktok:    '🎵 TikTok',
  youtube:   '▶️ YouTube',
  twitter:   '𝕏 Twitter',
  facebook:  '👍 Facebook',
  spotify:   '🎧 Spotify',
  linkedin:  '🔗 LinkedIn',
  pinterest: '📌 Pinterest',
  snapchat:  '📱 Snapchat',
  telegram:  '💬 Telegram',
  twitch:    '🎮 Twitch',
};

// ─── POST /api/orders ─────────────────────────────────────────────────────────
// Called by home.html placeOrder()
// Body: { serviceId, link, qty }   (matches variable names in home.html)
// On success:
//   - deducts balance
//   - creates order with status 'pending'
//   - logs deduction transaction
//   - returns { success, order, newBalance }
//     where order has: id, svc, plat, link, qty, start, remain, status, cost, date
exports.placeOrder = async (req, res) => {
  try {
    const { serviceId, link, qty } = req.body;

    if (!serviceId || !link || !qty) {
      return res.status(400).json({ success: false, message: 'Service, link, and quantity are required.' });
    }

    const sid = Number(serviceId);
    const quantity = Number(qty);

    const service = await Service.findOne({ id: sid, isActive: true });
    if (!service) {
      return res.status(404).json({ success: false, message: 'Service not found or inactive.' });
    }

    // Validate quantity — matches: if(qty<s.min||qty>s.max) in home.html
    if (quantity < service.min || quantity > service.max) {
      return res.status(400).json({
        success: false,
        message: `Qty must be ${service.min.toLocaleString()}–${service.max.toLocaleString()}`,
      });
    }

    // Cost = (qty / 1000) * rate — exact formula from home.html
    const cost = parseFloat(((quantity / 1000) * service.rate).toFixed(4));

    const user = await User.findById(req.user._id);

    // Matches: if(cost>balance) showToast('Insufficient balance — add funds first','err')
    if (user.balance < cost) {
      return res.status(400).json({
        success: false,
        message: 'Insufficient balance — add funds first',
      });
    }

    // Deduct balance
    const balanceBefore = user.balance;
    user.balance    = parseFloat((user.balance - cost).toFixed(4));
    user.totalSpent = parseFloat((user.totalSpent + cost).toFixed(4));
    await user.save();

    // Create order — fields match ORDERS array in home.html and my-orders.html
    const order = await Order.create({
      user:       user._id,
      serviceRef: service._id,
      svc:        service.name,
      plat:       PLAT_LABEL[service.plat] || service.plat,
      link:       link.trim(),
      qty:        quantity,
      start:      0,
      remain:     quantity,
      status:     'pending',
      cost,
    });

    // Log deduction transaction
    await Transaction.create({
      user:          user._id,
      type:          'deduction',
      amount:        cost,
      balanceBefore,
      balanceAfter:  user.balance,
      method:        'System',
      status:        'approved',
      note:          `Order #${order.id}: ${service.name}`,
      orderId:       order.id,
    });

    res.status(201).json({
      success: true,
      // Matches showToast: `✅ Order #${orderCounter} placed! $${cost.toFixed(2)} deducted`
      message: `Order #${order.id} placed! $${cost.toFixed(2)} deducted`,
      order:   order.toJSON(),
      // newBalance used to call updateBalUI() — updates tb-bal, sb-bal, bal-stat, s-bal
      newBalance: user.balance,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── GET /api/orders/my-orders ────────────────────────────────────────────────
// Called by my-orders.html on load
// Query: ?status=pending|in_progress|completed|cancelled|all  (matches pill filters)
//        ?search=text    (matches search input)
//        ?sort=newest|oldest|cost-hi|cost-lo  (matches sort select)
//        ?page=1  ?limit=20
// Returns orders shaped exactly like ORDERS array in my-orders.html:
//   { id, date, svc, plat, link, qty, start, remain, status, cost }
exports.getMyOrders = async (req, res) => {
  try {
    const { status, search, sort = 'newest', page = 1, limit = 50 } = req.query;

    const filter = { user: req.user._id };
    if (status && status !== 'all') filter.status = status;
    if (search) {
      const q = search.toLowerCase();
      filter.$or = [
        { svc:  { $regex: q, $options: 'i' } },
        { link: { $regex: q, $options: 'i' } },
      ];
    }

    // Sort matches the sort select in my-orders.html
    let sortOpt = { createdAt: -1 }; // newest
    if (sort === 'oldest')  sortOpt = { createdAt:  1 };
    if (sort === 'cost-hi') sortOpt = { cost: -1 };
    if (sort === 'cost-lo') sortOpt = { cost:  1 };

    const total  = await Order.countDocuments(filter);
    const orders = await Order.find(filter)
      .sort(sortOpt)
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit))
      .select('-user -serviceRef -__v');

    res.json({
      success: true,
      orders:  orders.map(o => o.toJSON()),
      total,
      page:    Number(page),
      pages:   Math.ceil(total / Number(limit)),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── GET /api/orders/dashboard-stats ─────────────────────────────────────────
// Called by home.html on load to populate:
//   #total-orders-stat  → stats.totalOrders
//   #bal-stat, #tb-bal, #sb-bal  → user.balance  (also returned from /me)
//   #panel-total         → stats.panelTotal (all orders across all users)
//   recentOrders        → last 5 orders for the recent-tb table
//   chart data          → ordersLast7Days array (7 numbers, Mon–Sun)
exports.getDashboardStats = async (req, res) => {
  try {
    const uid = req.user._id;

    const [
      totalOrders,
      completedOrders,
      inProgressOrders,
      pendingOrders,
      panelTotal,
      recentOrders,
    ] = await Promise.all([
      Order.countDocuments({ user: uid }),
      Order.countDocuments({ user: uid, status: 'completed' }),
      Order.countDocuments({ user: uid, status: 'in_progress' }),
      Order.countDocuments({ user: uid, status: 'pending' }),
      Order.countDocuments({}),                              // all-panel counter shown as panel-total
      Order.find({ user: uid }).sort({ createdAt: -1 }).limit(5).select('-user -serviceRef -__v'),
    ]);

    // Orders per day last 7 days (Mon→Sun) — for chart bars in home.html
    const now   = new Date();
    const days  = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      days.push(d);
    }
    const chartCounts = await Promise.all(days.map(d => {
      const start = new Date(d); start.setHours(0, 0, 0, 0);
      const end   = new Date(d); end.setHours(23, 59, 59, 999);
      return Order.countDocuments({ user: uid, createdAt: { $gte: start, $lte: end } });
    }));

    const user = await User.findById(uid);

    res.json({
      success: true,
      stats: {
        balance:          user.balance,        // shown in #tb-bal, #sb-bal, #bal-stat, #s-bal
        totalSpent:       user.totalSpent,
        totalOrders,                           // #total-orders-stat
        completedOrders,                       // completed stat card
        inProgressOrders,                      // in-progress stat card
        pendingOrders,
        panelTotal,                            // #panel-total live ticker
      },
      recentOrders: recentOrders.map(o => o.toJSON()),
      // chart: array of 7 numbers + day labels matching home.html renderChart()
      chart: {
        counts: chartCounts,
        labels: days.map(d => d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 1)),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── GET /api/orders/:orderId ─────────────────────────────────────────────────
// Called by my-orders.html viewOrder() to open the detail modal
exports.getOrder = async (req, res) => {
  try {
    const order = await Order.findOne({ id: Number(req.params.orderId), user: req.user._id });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    res.json({ success: true, order: order.toJSON() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── POST /api/orders/:orderId/refill ────────────────────────────────────────
// Called by my-orders.html requestRefill() from detail modal
exports.requestRefill = async (req, res) => {
  try {
    const order = await Order.findOne({ id: Number(req.params.orderId), user: req.user._id });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (order.status !== 'completed') {
      return res.status(400).json({ success: false, message: 'Only completed orders can be refilled.' });
    }
    // Mark for refill — admin processes it
    order.status = 'pending';
    order.remain = order.qty;
    order.start  = 0;
    await order.save();
    res.json({ success: true, message: `Refill requested for order #${order.id}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── ADMIN: GET /api/orders/admin/all ────────────────────────────────────────
exports.adminGetAllOrders = async (req, res) => {
  try {
    const { status, page = 1, limit = 30 } = req.query;
    const filter = {};
    if (status && status !== 'all') filter.status = status;

    const total  = await Order.countDocuments(filter);
    const orders = await Order.find(filter)
      .populate('user', 'username email firstName lastName')
      .sort({ createdAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit));

    res.json({ success: true, orders: orders.map(o => o.toJSON()), total });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ─── ADMIN: PUT /api/orders/admin/:orderId/status ─────────────────────────────
// Updates order status, start count, remain.
// Cancellation auto-refunds the user.
exports.adminUpdateOrder = async (req, res) => {
  try {
    const { status, start, remain } = req.body;
    const order = await Order.findOne({ id: Number(req.params.orderId) });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });

    const prevStatus = order.status;
    if (status) order.status = status;
    if (start  !== undefined) order.start  = Number(start);
    if (remain !== undefined) order.remain = Number(remain);
    await order.save();

    // Auto-refund if cancelling a non-cancelled order
    if (status === 'cancelled' && prevStatus !== 'cancelled') {
      const user = await User.findById(order.user);
      const balanceBefore = user.balance;
      user.balance = parseFloat((user.balance + order.cost).toFixed(4));
      user.totalSpent = Math.max(0, parseFloat((user.totalSpent - order.cost).toFixed(4)));
      await user.save();

      await Transaction.create({
        user: order.user, type: 'refund',
        amount: order.cost, balanceBefore, balanceAfter: user.balance,
        method: 'System', status: 'approved',
        note: `Refund for cancelled order #${order.id}`, orderId: order.id,
      });
    }

    res.json({ success: true, order: order.toJSON() });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};