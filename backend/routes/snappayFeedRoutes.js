// backend/routes/snappayFeedRoutes.js
const express = require('express');
const { protect, admin } = require('../middleware/authMiddleware');
const snappayFeedAuth = require('../middleware/snappayFeedAuth');
const { getSnappayFeed, getSnappayFeedItem } = require('../controllers/snappayFeedController');

const router = express.Router();

/* پیش‌نمایش برای ادمین سایت خودمان — قبل از middleware توکن فید تعریف می‌شود
   تا بدون SNAPPAY_FEED_TOKEN هم بتوان خروجی را تست کرد. */
router.get('/preview', protect, admin, getSnappayFeed);
router.get('/preview/:idOrSlug', protect, admin, getSnappayFeedItem);

router.use(snappayFeedAuth);

// لیست صفحه‌بندی‌شده: /api/snappay/feed?page=1&size=100
router.get('/', getSnappayFeed);
// تک‌محصول: /api/snappay/feed/<id یا slug>
router.get('/:idOrSlug', getSnappayFeedItem);

module.exports = router;