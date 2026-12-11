const mongoose = require('mongoose');

const RoadReportSchema = new mongoose.Schema({
  // Reporter Information
  reporter_name: {
    type: String,
    required: false,
    trim: true
  },
  reporter_phone: {
    type: String,
    required: false,
    trim: true
  },
  reporter_email: {
    type: String,
    trim: true
  },

  // Location Information
  location: {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point'
    },
    coordinates: {
      type: [Number], // [longitude, latitude]
      required: true,
      validate: {
        validator: function(v) {
          return v.length === 2 && v[0] >= -180 && v[0] <= 180 && v[1] >= -90 && v[1] <= 90;
        },
        message: 'Invalid coordinates format. Must be [longitude, latitude]'
      }
    }
  },
  location_name: {
    type: String,
    required: true,
    trim: true
  },
  location_source: {
    type: String,
    enum: ['gps', 'map'],
    default: 'gps'
  },
  readable_address: {
    governorate: { type: String, trim: true },
    area: { type: String, trim: true },
    street: { type: String, trim: true },
    landmark: { type: String, trim: true },
    display: { type: String, trim: true }
  },
  district: {
    type: String,
    required: true,
    trim: true
  },
  city: {
    type: String,
    trim: true
  },
  road_name: {
    type: String,
    required: true,
    trim: true
  },

  // Road Condition Details
  condition: {
    type: String,
    required: true,
    enum: ['blocked', 'damaged', 'flooded', 'landslide', 'accident', 'hazardous', 'debris', 'closed', 'electric', 'construction', 'traffic', 'other'],
    default: 'blocked'
  },
  severity: {
    type: String,
    required: true,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium'
  },
  description: {
    type: String,
    required: true,
    trim: true
  },
  affected_lanes: {
    type: String,
    enum: ['all', 'partial', 'one_lane', 'shoulder'],
    default: 'all'
  },
  traffic_status: {
    type: String,
    enum: ['completely_blocked', 'slow_moving', 'one_way', 'detour_available', 'normal'],
    default: 'completely_blocked'
  },

  // Additional Information
  estimated_clearance_time: {
    type: String,
    trim: true
  },
  alternative_route: {
    type: String,
    trim: true
  },
  emergency_vehicles_accessible: {
    type: Boolean,
    default: false
  },
  casualties_reported: {
    type: Boolean,
    default: false
  },
  casualties_count: {
    type: Number,
    default: 0
  },

  // Media
  photos: [{
    url: String,
    mime_type: String,
    size_bytes: Number,
    captured_at: Date,
    camera_capture: { type: Boolean, default: false },
    uploaded_at: {
      type: Date,
      default: Date.now
    }
  }],
  gps_accuracy_m: {
    type: Number,
    min: 0
  },
  captured_at: {
    type: Date
  },
  server_received_at: {
    type: Date,
    default: Date.now
  },
  evidence: {
    live_camera: { type: Boolean, default: false },
    gps_verified: { type: Boolean, default: false }
  },
  trust_level: {
    type: String,
    enum: ['low', 'medium', 'high'],
    default: 'low'
  },
  trust_reasons: [{
    type: String,
    trim: true
  }],
  review_flags: [{
    type: String,
    trim: true
  }],
  reporter_distance_m: {
    type: Number,
    min: 0
  },
  duplicate_group_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RoadReport'
  },
  duplicate_group_center: {
    type: [Number],
    validate: {
      validator: (coordinates) => !coordinates?.length ||
        (coordinates.length === 2 &&
          coordinates[0] >= -180 && coordinates[0] <= 180 &&
          coordinates[1] >= -90 && coordinates[1] <= 90),
      message: 'Duplicate group centre must be a valid [longitude, latitude] point.'
    }
  },
  confirmations: [{
    device_hash: { type: String, trim: true },
    account_id: { type: String, trim: true },
    confirmed_at: { type: Date, default: Date.now }
  }],
  submitted_device_hash: {
    type: String,
    trim: true,
    select: false
  },
  submitted_account_id: {
    type: String,
    trim: true,
    select: false
  },
  rejected_at: Date,
  rejected_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  rejected_reason: { type: String, trim: true },
  reviewed_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewed_by_id: { type: String, trim: true, select: false },
  reviewed_by_name: { type: String, trim: true, select: false },
  reviewed_at: Date,

  // Status and Verification
  status: {
    type: String,
    enum: ['pending', 'verified', 'in_progress', 'resolved', 'dismissed', 'rejected'],
    default: 'pending'
  },
  verification_status: {
    type: String,
    enum: ['UNVERIFIED', 'UNDER_REVIEW', 'CORROBORATED', 'OFFICIALLY_VERIFIED', 'RESOLVED', 'REJECTED', 'EXPIRED'],
    default: 'UNVERIFIED'
  },
  verification_history: [{
    status: {
      type: String,
      enum: ['UNVERIFIED', 'UNDER_REVIEW', 'CORROBORATED', 'OFFICIALLY_VERIFIED', 'RESOLVED', 'REJECTED', 'EXPIRED']
    },
    changed_at: { type: Date, default: Date.now },
    changed_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    changed_by_name: { type: String, trim: true },
    reason: { type: String, trim: true }
  }],
  source: {
    name: { type: String, trim: true, default: 'Najda community reports' },
    type: {
      type: String,
      enum: ['COMMUNITY', 'ADMINISTRATOR', 'OFFICIAL_AUTHORITY', 'EXTERNAL_PROVIDER'],
      default: 'COMMUNITY'
    },
    external_reference_id: { type: String, trim: true },
    source_url: { type: String, trim: true },
    retrieved_at: Date,
    last_successful_sync: Date,
    freshness: { type: String, enum: ['CURRENT', 'STALE', 'UNKNOWN'], default: 'UNKNOWN' }
  },
  official_authority: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RoadAuthority'
  },
  affected_segment: {
    road_name: { type: String, trim: true },
    direction: { type: String, trim: true },
    affected_section: { type: String, trim: true },
    coordinates: {
      type: [[Number]],
      validate: {
        validator: (coordinates) => !coordinates?.length ||
          (coordinates.length >= 2 && coordinates.every((point) =>
            point.length === 2 &&
            point[0] >= -180 && point[0] <= 180 &&
            point[1] >= -90 && point[1] <= 90
          )),
        message: 'Affected segment must contain at least two valid [longitude, latitude] points.'
      }
    },
    affected_extent: {
      type: String,
      enum: ['partial', 'complete', 'unknown'],
      default: 'unknown'
    }
  },
  expected_resolution_at: Date,
  expires_at: Date,
  audit_log: [{
    action: { type: String, required: true, trim: true },
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actor_name: { type: String, trim: true },
    details: { type: String, trim: true },
    created_at: { type: Date, default: Date.now }
  }],
  verified_by: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  verified_at: {
    type: Date
  },
  resolution_notes: {
    type: String,
    trim: true
  },
  resolved_at: {
    type: Date
  },

  // Engagement Metrics
  views: {
    type: Number,
    default: 0
  },
  helpful_count: {
    type: Number,
    default: 0
  },
  not_helpful_count: {
    type: Number,
    default: 0
  },

  // Metadata
  ip_address: {
    type: String
  },
  user_agent: {
    type: String
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium'
  }
}, {
  timestamps: true,
  collection: 'road_reports'
});

// Indexes for better query performance
RoadReportSchema.index({ location: '2dsphere' });
RoadReportSchema.index({ district: 1, status: 1 });
RoadReportSchema.index({ condition: 1, severity: 1 });
RoadReportSchema.index({ status: 1, createdAt: -1 });
RoadReportSchema.index({ road_name: 'text', location_name: 'text', description: 'text' });

// Virtual for age calculation
RoadReportSchema.virtual('age_hours').get(function() {
  return Math.floor((Date.now() - this.createdAt) / (1000 * 60 * 60));
});

// Method to mark as verified
RoadReportSchema.methods.verify = function(userId) {
  this.status = 'verified';
  this.verified_by = userId;
  this.verified_at = new Date();
  return this.save();
};

// Method to mark as resolved
RoadReportSchema.methods.resolve = function(notes) {
  this.status = 'resolved';
  this.resolved_at = new Date();
  this.resolution_notes = notes;
  return this.save();
};

// Static method to get reports by district
RoadReportSchema.statics.getByDistrict = function(district) {
  return this.find({ district, status: { $in: ['pending', 'verified', 'in_progress'] } })
    .sort({ severity: -1, createdAt: -1 });
};

// Static method to get nearby reports
RoadReportSchema.statics.getNearby = function(longitude, latitude, maxDistance = 5000) {
  return this.find({
    location: {
      $near: {
        $geometry: {
          type: 'Point',
          coordinates: [longitude, latitude]
        },
        $maxDistance: maxDistance
      }
    },
    status: { $in: ['pending', 'verified', 'in_progress'] }
  });
};

module.exports = mongoose.model('RoadReport', RoadReportSchema);
