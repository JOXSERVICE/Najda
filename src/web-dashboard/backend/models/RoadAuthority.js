const mongoose = require('mongoose');

const RoadAuthoritySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  organization_type: {
    type: String,
    enum: ['road_authority', 'traffic_authority', 'emergency_agency', 'maintenance_organization'],
    required: true
  },
  registration_number: { type: String, trim: true },
  website: { type: String, trim: true },
  contact_email: { type: String, trim: true },
  contact_phone: { type: String, trim: true, select: false },
  verification_status: {
    type: String,
    enum: ['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED'],
    default: 'PENDING'
  },
  registered_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  verified_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verified_at: Date,
  verification_reason: { type: String, trim: true },
  supporting_documents: [{
    name: String,
    url: String,
    uploaded_at: { type: Date, default: Date.now }
  }],
  audit_log: [{
    action: { type: String, required: true },
    actor_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    details: String,
    created_at: { type: Date, default: Date.now }
  }]
}, { timestamps: true, collection: 'road_authorities' });

RoadAuthoritySchema.index({ name: 'text', registration_number: 'text' });
RoadAuthoritySchema.index({ verification_status: 1, organization_type: 1 });

module.exports = mongoose.model('RoadAuthority', RoadAuthoritySchema);
