const mongoose = require('mongoose');
const viewLogSchema = new mongoose.Schema({
  entityType: { type: String, required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
  viewerKey: { type: String, required: true },
  bucket: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now }
});

viewLogSchema.index({ entityType: 1, entityId: 1, viewerKey: 1, bucket: 1 }, { unique: true });
viewLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 172800 });

module.exports = mongoose.model('ViewLog', viewLogSchema);