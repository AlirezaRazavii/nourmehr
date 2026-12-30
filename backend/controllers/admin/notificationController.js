const mongoose = require('mongoose');
const Notification = require('../../models/Notification');
const { PERMISSIONS } = require('../../config/permissions');

// هر نوع اعلان فقط برای ادمینی قابل مشاهده است که مجوز همان بخش را داشته باشد
const TYPE_PERMISSIONS = {
  order: PERMISSIONS.ORDERS,
  ticket: PERMISSIONS.TICKETS,
  review: PERMISSIONS.REVIEWS,
  comment: PERMISSIONS.BLOGS,
  user: PERMISSIONS.USERS,
  system: null,
};

const ALL_TYPES = Object.keys(TYPE_PERMISSIONS);

const allowedTypesFor = (user) => {
  if (!user) return [];
  if (user.isSuperAdmin) return ALL_TYPES;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return ALL_TYPES.filter((type) => {
    const needed = TYPE_PERMISSIONS[type];
    return !needed || perms.includes(needed);
  });
};

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const unreadCountFor = (allowed) =>
  Notification.countDocuments({ type: { $in: allowed }, isRead: false });

const typeCountsFor = async (allowed) => {
  const counts = {};
  ALL_TYPES.forEach((type) => { counts[type] = 0; });
  if (!allowed.length) return counts;
  const rows = await Notification.aggregate([
    { $match: { type: { $in: allowed }, isRead: false } },
    { $group: { _id: '$type', count: { $sum: 1 } } },
  ]);
  rows.forEach((row) => {
    if (row._id in counts) counts[row._id] = row.count;
  });
  return counts;
};

const parsePaging = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit };
};

const emptyPage = (limit, unreadCount, counts, totalAll = 0) => ({
  success: true,
  data: [],
  total: 0,
  page: 1,
  limit,
  totalPages: 1,
  unreadCount,
  counts,
  totalAll,
  serverTime: Date.now(),
});

// GET /api/admin/notifications
// پارامترها: type، unread=1، q، page، limit
exports.getNotifications = async (req, res) => {
  try {
    const allowed = allowedTypesFor(req.user);
    const { page, limit } = parsePaging(req.query);
    if (!allowed.length) {
      return res.json(emptyPage(limit, 0, await typeCountsFor([]), 0));
    }

    const filter = { type: { $in: allowed } };
    const requestedType = String(req.query.type || '').trim();
    if (requestedType) {
      if (!allowed.includes(requestedType)) {
        const [unreadCount, counts, totalAll] = await Promise.all([
          unreadCountFor(allowed),
          typeCountsFor(allowed),
          Notification.countDocuments({ type: { $in: allowed } }),
        ]);
        return res.json(emptyPage(limit, unreadCount, counts, totalAll));
      }
      filter.type = requestedType;
    }
    if (req.query.unread === '1' || req.query.unread === 'true') {
      filter.isRead = false;
    }
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ title: rx }, { message: rx }];
    }

    const [items, total, unreadCount, counts, totalAll] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Notification.countDocuments(filter),
      unreadCountFor(allowed),
      typeCountsFor(allowed),
      Notification.countDocuments({ type: { $in: allowed } }),
    ]);

    res.json({
      success: true,
      data: items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      unreadCount,
      counts,
      totalAll,
      serverTime: Date.now(),
    });
  } catch (error) {
    console.error('[notification] getNotifications error:', error);
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// اعلانی که برای این ادمین قابل دسترسی است (از نظر نوع/مجوز) پیدا می‌کند
const loadVisible = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, message: 'شناسهٔ اعلان نامعتبر است' });
    return null;
  }
  const allowed = allowedTypesFor(req.user);
  const notification = await Notification.findOne({ _id: id, type: { $in: allowed } });
  if (!notification) {
    res.status(404).json({ success: false, message: 'اعلان یافت نشد' });
    return null;
  }
  return notification;
};

// PUT /api/admin/notifications/:id/read
exports.markAsRead = async (req, res) => {
  try {
    const notification = await loadVisible(req, res);
    if (!notification) return;
    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await notification.save();
    }
    const unreadCount = await unreadCountFor(allowedTypesFor(req.user));
    res.json({ success: true, data: notification, unreadCount });
  } catch (error) {
    console.error('[notification] markAsRead error:', error);
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// PUT /api/admin/notifications/:id/unread
exports.markAsUnread = async (req, res) => {
  try {
    const notification = await loadVisible(req, res);
    if (!notification) return;
    if (notification.isRead) {
      notification.isRead = false;
      notification.readAt = null;
      await notification.save();
    }
    const unreadCount = await unreadCountFor(allowedTypesFor(req.user));
    res.json({ success: true, data: notification, unreadCount });
  } catch (error) {
    console.error('[notification] markAsUnread error:', error);
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// PUT /api/admin/notifications/read-all
exports.markAllAsRead = async (req, res) => {
  try {
    const allowed = allowedTypesFor(req.user);
    const result = await Notification.updateMany(
      { type: { $in: allowed }, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    res.json({ success: true, modifiedCount: result.modifiedCount || 0, unreadCount: 0 });
  } catch (error) {
    console.error('[notification] markAllAsRead error:', error);
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// DELETE /api/admin/notifications/:id
exports.deleteNotification = async (req, res) => {
  try {
    const notification = await loadVisible(req, res);
    if (!notification) return;
    const wasUnread = !notification.isRead;
    await notification.deleteOne();
    const unreadCount = await unreadCountFor(allowedTypesFor(req.user));
    res.json({ success: true, wasUnread, unreadCount });
  } catch (error) {
    console.error('[notification] deleteNotification error:', error);
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// DELETE /api/admin/notifications/read — حذف همهٔ اعلان‌های خوانده‌شده (در محدودهٔ مجوز ادمین)
exports.clearRead = async (req, res) => {
  try {
    const allowed = allowedTypesFor(req.user);
    const result = await Notification.deleteMany({ type: { $in: allowed }, isRead: true });
    res.json({ success: true, deletedCount: result.deletedCount || 0 });
  } catch (error) {
    console.error('[notification] clearRead error:', error);
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};
