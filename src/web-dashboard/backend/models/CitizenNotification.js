const mongoose = require('mongoose');

const CitizenNotificationSchema = new mongoose.Schema({
  citizen_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CitizenUser',
    required: true
  },
  event_key: {
    type: String,
    required: true
  },
  type: {
    type: String,
    enum: ['road_report_resolved'],
    required: true
  },
  incident_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RoadReport',
    required: true
  },
  title_ar: { type: String, required: true },
  title_en: { type: String, required: true },
  body_ar: { type: String, required: true },
  body_en: { type: String, required: true },
  url: { type: String, required: true },
  read_at: { type: Date, default: null }
}, { timestamps: true });

CitizenNotificationSchema.index({ citizen_id: 1, createdAt: -1 });
CitizenNotificationSchema.index({ citizen_id: 1, event_key: 1 }, { unique: true });

module.exports = mongoose.model('CitizenNotification', CitizenNotificationSchema);
