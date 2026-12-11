const mongoose = require('mongoose');

const ExternalDataSourceSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  source_type: {
    type: String,
    enum: ['official_authority', 'traffic_agency', 'maintenance_organization', 'approved_provider', 'community'],
    required: true
  },
  external_reference_id: { type: String, trim: true },
  source_url: { type: String, trim: true },
  retrieved_at: Date,
  last_successful_sync: Date,
  freshness: { type: String, enum: ['CURRENT', 'STALE', 'UNKNOWN'], default: 'UNKNOWN' },
  status: { type: String, enum: ['CONNECTED', 'MANUAL', 'DISABLED'], default: 'MANUAL' },
  sync_error: { type: String, trim: true },
  audit_log: [{
    action: { type: String, required: true },
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    details: String,
    created_at: { type: Date, default: Date.now }
  }]
}, { timestamps: true, collection: 'external_data_sources' });

ExternalDataSourceSchema.index({ source_type: 1, status: 1 });

module.exports = mongoose.model('ExternalDataSource', ExternalDataSourceSchema);
