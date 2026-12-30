const Cart = require('../models/Cart');
const Product = require('../models/Product');
const { resolveUnitPrice } = require('../utils/pricing');
const { resolvePaymentPolicy } = require('../utils/paymentPolicy');
const Setting = require('../models/Setting');


const getUnitPrice = (product, sizeName) => resolveUnitPrice(product, sizeName).final;
// دریافت سبد خرید با محاسبه قیمت‌های لحظه‌ای (با احتساب تخفیف محصول)
const getCart = async (req, res) => {
  try {
    let cart = await Cart.findOne({ user: req.user._id }).populate('items.product');
    if (!cart) {
      cart = { items: [] };
    }
    let subtotal = 0;
    const cartItems = cart.items.map(item => {
      const product = item.product;
      const unitPrice = getUnitPrice(product, item.size);
      const total = unitPrice * item.quantity;
      subtotal += total;
      return {
        _id: item._id,
        productId: product._id,
        name: product.name,
        image: product.mainImage ? product.mainImage : '/placeholder.png',
        quantity: item.quantity,
        color: item.color,
        size: item.size || '',
        unitPrice: unitPrice,
        totalPrice: total,
        stock: product.stock,
        inStock: product.stock >= item.quantity
      };
    });
    // هزینه ارسال در مرحله checkout محاسبه می‌شود، نه اینجا
    const shippingCost = 0;
    const total = subtotal;
    // ⭐ سیاست درگاه + پیشنهاد کارمزد (اگر در تنظیمات فعال باشد)
    let feeConfig = null;
    try {
      const s = await Setting.findOne().select('creditFee').lean();
      feeConfig = (s && s.creditFee) || null;
    } catch (e) {
      console.error('[getCart] load creditFee settings:', e.message);
    }
    const policy = resolvePaymentPolicy(cart.items, feeConfig);
    res.json({
      success: true,
      cart: {
        items: cartItems,
        subtotal,
        shippingCost,
        discount: 0,
        total,
        ...policy,
        serverTime: Date.now()
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// افزودن آیتم به سبد (با بررسی موجودی و تخفیف محصول)
const addToCart = async (req, res) => {
  try {
    const { productId, quantity = 1, color = '', size = '' } = req.body;
    const product = await Product.findById(productId);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    if (product.stock < quantity) return res.status(400).json({ success: false, message: 'Insufficient stock' });

    let cart = await Cart.findOne({ user: req.user._id });
    if (!cart) {
      cart = new Cart({ user: req.user._id, items: [] });
    }
    const existingItem = cart.items.find(item => item.product.toString() === productId && item.color === color && (item.size || '') === (size || ''));
    if (existingItem) {
      existingItem.quantity += quantity;
    } else {
      cart.items.push({ product: productId, quantity, color, size });
    }
    await cart.save();
    res.json({ success: true, message: 'Item added to cart' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// بروزرسانی تعداد آیتم سبد
const updateCartItem = async (req, res) => {
  try {
    const { itemId } = req.params;
    const { quantity } = req.body;
    const cart = await Cart.findOne({ user: req.user._id });
    if (!cart) return res.status(404).json({ success: false, message: 'Cart not found' });
    const item = cart.items.id(itemId);
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
    const product = await Product.findById(item.product);
    if (product.stock < quantity) return res.status(400).json({ success: false, message: 'Insufficient stock' });
    item.quantity = quantity;
    await cart.save();
    res.json({ success: true, message: 'Cart updated' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// حذف آیتم از سبد
const removeCartItem = async (req, res) => {
  try {
    const { itemId } = req.params;
    const cart = await Cart.findOne({ user: req.user._id });
    if (!cart) return res.status(404).json({ success: false, message: 'Cart not found' });
    cart.items.pull({ _id: itemId });
    await cart.save();
    res.json({ success: true, message: 'Item removed' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

// خالی کردن سبد خرید
const clearCart = async (req, res) => {
  try {
    await Cart.findOneAndDelete({ user: req.user._id });
    res.json({ success: true, message: 'Cart cleared' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'خطای داخلی سرور' });
  }
};

module.exports = { getCart, addToCart, updateCartItem, removeCartItem, clearCart };