const mongoose = require('mongoose');

const HazardReportSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['flood', 'building-collapse', 'fire', 'gas-leak', 'electric', 'road-accident'],
    required: true
  },
  location: {
    lat: {
      type: Number,
      required: true,
      min: 22,
      max: 32.2
    },
    lng: {
      type: Number,
      required: true,
      min: 24.5,
      max: 36.9
    }
  },
  note: {
    type: String,
    trim: true,
    maxlength: 300,
    default: ''
  },
  address: {
    type: String,
    trim: true,
    maxlength: 250,
    default: ''
  },
  landmark: {
    type: String,
    trim: true,
    maxlength: 150,
    default: ''
  },
  water_entered_home: {
    type: Boolean,
    default: null
  },
  photo_data_url: {
    type: String,
    default: null
  },
  status: {
    type: String,
    enum: ['pending', 'verified', 'rejected', 'resolved'],
    default: 'pending'
  },
  created_at: {
    type: Date,
    default: Date.now
  },
  verified_at: Date,
  verified_by: String,
  resolved_at: Date,
  resolution_note: {
    type: String,
    trim: true,
    maxlength: 300
  }
}, {
  timestamps: true,
  collection: 'hazard_reports'
});

HazardReportSchema.index({ status: 1, type: 1, created_at: -1 });

module.exports = mongoose.model('HazardReport', HazardReportSchema);
