const Setting = require('../../models/Setting');
const { getOrSet, del } = require('../../utils/cache');

const getSettings = async (req, res) => {
  try {
    let settings = await Setting.findOne();
    if (!settings) {
      settings = new Setting();
      await settings.save();
    }
    if (!settings.shippingOptions || settings.shippingOptions.length === 0) {
      settings.shippingOptions = [
        { id: 'bus', title: 'ارسال با اتوبوس', description: '', postPaid: true, cost: 0, icon: '🚌', isActive: true, minOrder: 0 },
        { id: 'post', title: 'ارسال با پست', description: '', postPaid: true, cost: 0, icon: '📮', isActive: true, minOrder: 0 }
      ];
      await settings.save();
    }
    res.json({ success: true, data: settings });
  } catch (error) {
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

const updateSettings = async (req, res) => {
  try {
    let settings = await Setting.findOne();
    if (!settings) settings = new Setting();
        Object.assign(settings, req.body);

    // ⭐ کارمزد درگاه اعتباری: فقط عدد معتبر و در بازه ذخیره شود
    if (settings.creditFee) {
      const p = Number(settings.creditFee.percent);
      settings.creditFee.enabled = settings.creditFee.enabled === true;
      settings.creditFee.percent = Number.isFinite(p) && p > 0 && p < 100 ? p : 14;
    }
    await settings.save();
    del('public:settings');
    res.json({ success: true, data: settings });
  } catch (error) {
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// نسخهٔ عمومی برای صفحات فرانت (مثل صفحه تماس و چه‌ک‌اوت) — فیلدهای لازم
const getPublicSettings = async (req, res) => {
  try {
    const data = await getOrSet('public:settings', 600, async () => {
      let settings = await Setting.findOne();
      if (!settings) { settings = new Setting(); await settings.save(); }
      if (!settings.shippingOptions || settings.shippingOptions.length === 0) {
        settings.shippingOptions = [
          { id: 'bus', title: 'ارسال با اتوبوس', description: '', postPaid: true, cost: 0, icon: '🚌', isActive: true, minOrder: 0 },
          { id: 'post', title: 'ارسال با پست', description: '', postPaid: true, cost: 0, icon: '📮', isActive: true, minOrder: 0 }
        ];
        await settings.save();
      }
      return {
        siteName: settings.siteName,
        siteTagline: settings.siteTagline,
        currency: settings.currency,
        currencySymbol: settings.currencySymbol,
        contactPhone: settings.contactPhone || '',
        contactEmail: settings.contactEmail || '',
        address: settings.address || '',
        contactHours: settings.contactHours || '',
        mapUrl: settings.mapUrl || '',
        socialMedia: settings.socialMedia || {},
        enableRegistration: settings.enableRegistration,
        enableGoogleLogin: settings.enableGoogleLogin,
        enableSmsLogin: settings.enableSmsLogin,
        shippingMethods: settings.shippingMethods || [],
                shippingOptions: settings.shippingOptions || [],
        creditFee: {
          enabled: settings.creditFee?.enabled === true,
          percent: Number(settings.creditFee?.percent) || 14
        },
        seo: settings.seo || {},
      };
    });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

module.exports = { getSettings, updateSettings, getPublicSettings };