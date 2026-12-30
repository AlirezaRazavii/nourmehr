const Ticket = require('../models/Ticket');
const { createNotification } = require('../utils/notify');

// فرم تماس عمومی → ثبت به‌صورت تیکت تا در پنل ادمین (تیکت‌ها) دیده شود
const createContactMessage = async (req, res) => {
  try {
    const str = (v) => (typeof v === 'string' ? v.trim() : '');
    const name = str(req.body.name);
    const email = str(req.body.email);
    const phone = str(req.body.phone);
    const subject = str(req.body.subject);
    const message = str(req.body.message);

    if (!name || !email || !message) {
      return res.status(400).json({ success: false, message: 'نام، ایمیل و پیام الزامی است' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'ایمیل معتبر نیست' });
    }
    if (
      name.length > 100 ||
      email.length > 150 ||
      phone.length > 20 ||
      subject.length > 150 ||
      message.length > 3000
    ) {
      return res.status(400).json({ success: false, message: 'طول برخی فیلدها بیش از حد مجاز است' });
    }

    const ticketData = {
      name,
      email,
      phone,
      subject: subject || 'پیام از فرم تماس',
      status: 'open',
      priority: 'medium',
      messages: [{ from: 'customer', text: message }],
    };
    // اگر کاربر لاگین کرده باشد، تیکت به حساب او وصل می‌شود تا در پنل کاربری ببیند
    if (req.user) {
      ticketData.user = req.user._id;
      ticketData.phone = phone || req.user.phone || '';
    }
    const ticket = await Ticket.create(ticketData);

    await createNotification({
      type: 'ticket',
      title: 'پیام جدید از فرم تماس',
      message: `${name} پیام جدیدی با موضوع «${ticket.subject}» از فرم تماس ارسال کرد.`,
      link: `/admin/tickets?open=${ticket._id}`
    });

    res.status(201).json({ success: true, message: 'پیام شما با موفقیت ثبت شد', ticketId: ticket._id });
  } catch (error) {
    console.error('[contact] create error:', error.message);
    res.status(500).json({ success: false, message: 'خطا در ثبت پیام' });
  }
};

module.exports = { createContactMessage };
