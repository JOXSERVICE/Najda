const mongoose = require('mongoose');

const WebPushSubscriptionSchema = new mongoose.Schema({
  citizen_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CitizenUser',
    required: true,
    index: true
  },
  endpoint: {
    type: String,
    required: true,
    trim: true,
    unique: true
  },
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true }
  },
  expires_at: {
    type: Date,
    default: null
  }
}, { timestamps: true });

WebPushSubscriptionSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true });

module.exports = mongoose.model('WebPushSubscription', WebPushSubscriptionSchema);
