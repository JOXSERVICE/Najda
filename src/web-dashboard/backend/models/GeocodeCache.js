const mongoose = require('mongoose');

const GeocodeCacheSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true
  },
  lat: {
    type: Number,
    required: true
  },
  lng: {
    type: Number,
    required: true
  },
  address: {
    type: String,
    default: ''
  },
  address_parts: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  display_name: {
    type: String,
    default: ''
  },
  landmark: {
    type: String,
    default: ''
  },
  updated_at: {
    type: Date,
    default: Date.now
  }
}, {
  collection: 'geocode_cache'
});

GeocodeCacheSchema.index({ updated_at: 1 }, { expireAfterSeconds: 86400 });

module.exports = mongoose.model('GeocodeCache', GeocodeCacheSchema);
