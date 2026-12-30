const express = require('express');
const router = express.Router();
const { getActivePopups, trackPopupEvent } = require('../controllers/popupController');

// تشخیص زبان مثل heroRoutes: هدر x-lang یا Accept-Language
const detectLanguage = (req, res, next) => {
  const header = req.headers['accept-language'] || '';
  const explicit = req.headers['x-lang'];

  req.language = explicit === 'en' || explicit === 'fa'
    ? explicit
    : (header.toLowerCase().startsWith('en') ? 'en' : 'fa');

  next();
};

router.get('/active', detectLanguage, getActivePopups);
router.post('/:id/event', trackPopupEvent);

module.exports = router;
