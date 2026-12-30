const jwt = require('jsonwebtoken');
const User = require('../models/User');

// اگر توکن معتبر بود req.user را ست می‌کند، در غیر این صورت بدون خطا رد می‌شود
const optionalAuth = async (req, res, next) => {
  let token = null;

  try {
    // هدر ناقص مثل «Bearer» بدون توکن نباید استخراج را کرش کند (باعث هنگ شدن درخواست می‌شد)
    const header = String(req.headers.authorization || '');
    if (/^Bearer/i.test(header)) {
      const bearer = /^Bearer\s+(.+)$/i.exec(header);
      token = bearer ? bearer[1].trim().replace(/^["']|["']$/g, '') : null;
    } else if (req.cookies && req.cookies.auth_token) {
      token = req.cookies.auth_token;
    }

    if (!token || token === 'null' || token === 'undefined') {
      return next();
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    const user = await User.findById(decoded.userId).select('-password');

    // همان قوانین protect، فقط بدون خطا دادن
    const versionOk = (decoded.tv ?? 0) === (user?.tokenVersion ?? 0);
    if (user && versionOk && user.status === 'active') {
      req.user = user;
    }
  } catch (err) {
    // توکن نامعتبر بود، به‌عنوان مهمان ادامه بده
  }
  next();
};


module.exports = { optionalAuth };
