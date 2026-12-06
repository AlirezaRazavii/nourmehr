const express = require('express');
const {
  getProducts,
  getProductBySlugOrId,
  getCategories,
} = require('../controllers/productController');
const { optionalAuth } = require('../middleware/optionalAuth');

const router = express.Router();

router.get('/categories', getCategories);
router.get('/', getProducts);
router.get('/:id', optionalAuth, getProductBySlugOrId);

module.exports = router;
