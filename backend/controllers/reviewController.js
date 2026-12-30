const mongoose = require('mongoose');
const Review = require('../models/Review');
const { createNotification, displayName } = require('../utils/notify');

// گرفتن نظرات تایید شده یک محصول خاص
exports.getProductReviews = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.productId)) {
      return res.json({ success: true, data: [] });
    }
    const reviews = await Review.find({ product: req.params.productId, isApproved: true }).sort({ createdAt: -1 });
    res.json({ success: true, data: reviews });
  } catch (err) {
    console.error('Error fetching reviews:', err);
    res.status(500).json({ success: false, message: 'Server Error' });
  }
};

// ثبت نظر جدید توسط کاربر (نیاز به لاگین دارد)
exports.createReview = async (req, res) => {
  try {
    const { productId } = req.body;
    const ratingNum = Number(req.body.rating);
    const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';

    if (!req.user) {
      return res.status(401).json({ success: false, message: 'برای ثبت نظر باید وارد حساب شوید' });
    }
    if (!productId || !mongoose.Types.ObjectId.isValid(String(productId))) {
      return res.status(400).json({ success: false, message: 'محصول نامعتبر است' });
    }
    if (!Number.isFinite(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      return res.status(400).json({ success: false, message: 'امتیاز باید بین ۱ تا ۵ باشد' });
    }
    if (!comment || comment.length < 2 || comment.length > 1500) {
      return res.status(400).json({ success: false, message: 'متن نظر باید بین ۲ تا ۱۵۰۰ کاراکتر باشد' });
    }

    const review = new Review({
      product: productId,
      user: req.user._id,
      name: req.user.name || req.user.email || 'کاربر نورمهر',
      rating: ratingNum,
      comment
    });

    await review.save();

    // ایجاد اعلان برای ادمین (خطای اعلان نباید ثبت نظر را متوقف کند)
    await createNotification({
      type: 'review',
      title: 'نظر جدید',
      message: `نظر جدیدی توسط ${displayName(req.user)} ثبت شد و نیاز به تایید دارد.`,
      link: '/admin/reviews'
    });

    res.status(201).json({ success: true, message: 'نظر شما با موفقیت ثبت شد و پس از تایید ادمین نمایش داده خواهد شد.' });
  } catch (err) {
    console.error('Error creating review:', err);
    res.status(500).json({ success: false, message: 'خطا در ثبت نظر' });
  }
};