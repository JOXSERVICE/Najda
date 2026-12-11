const { distance } = require('./road-hazard.service');

const INCIDENT_GROUP_DISTANCE_METERS = 50;
const OPEN_STATUSES = new Set(['pending', 'verified', 'in_progress']);
const CLOSED_STATUSES = new Set(['resolved', 'dismissed', 'rejected']);

const reportId = (report) => String(report._id);
const reportCenter = (report) => {
  const coordinates = report.duplicate_group_center || report.location?.coordinates;
  return Array.isArray(coordinates) && coordinates.length === 2 ? coordinates : null;
};

const reportExpiry = (report) => report.expires_at
  ? new Date(report.expires_at).getTime()
  : new Date(report.verified_at || report.createdAt || 0).getTime() +
    (report.status === 'pending' ? 2 : 12) * 60 * 60 * 1000;

const reportIsOpen = (report, now) => {
  if (!OPEN_STATUSES.has(report.status) || report.resolved_at || report.rejected_at) return false;
  return reportExpiry(report) > now;
};

const getIncidentAddress = (reports) => reports
  .map((report) => report.readable_address || {})
  .sort((left, right) => {
    const detailScore = (address) =>
      Number(Boolean(address.street)) * 4 +
      Number(Boolean(address.area)) * 2 +
      Number(Boolean(address.governorate)) +
      Number(Boolean(address.display));
    return detailScore(right) - detailScore(left);
  })[0] || {};

const groupRoadReportIncidents = (reports, now = Date.now(), { includeClosed = false } = {}) => {
  const eligible = reports
    .filter((report) => includeClosed
      ? (reportIsOpen(report, now) || CLOSED_STATUSES.has(report.status))
      : reportIsOpen(report, now))
    .filter((report) => report.location?.coordinates?.length === 2)
    .sort((left, right) =>
      new Date(left.createdAt || 0).getTime() - new Date(right.createdAt || 0).getTime()
    );
  const anchorByGroup = new Map();
  for (const report of eligible) {
    const groupId = String(report.duplicate_group_id || report._id);
    const center = reportCenter(report);
    if (center && !anchorByGroup.has(groupId)) anchorByGroup.set(groupId, center);
    if (reportId(report) === groupId && center) anchorByGroup.set(groupId, center);
  }

  const incidents = [];
  for (const report of eligible) {
    const groupId = String(report.duplicate_group_id || report._id);
    const requestedCenter = anchorByGroup.get(groupId) || report.location.coordinates;
    const condition = report.condition;
    const mayJoin = incidents.find((incident) =>
      incident.condition === condition &&
      incident.group_id === groupId &&
      distance(incident.center, report.location.coordinates) <= INCIDENT_GROUP_DISTANCE_METERS
    );
    if (mayJoin) {
      mayJoin.reports.push(report);
      continue;
    }

    const reportWithinAnchor = distance(requestedCenter, report.location.coordinates) <= INCIDENT_GROUP_DISTANCE_METERS;
    incidents.push({
      incident_id: reportWithinAnchor ? groupId : reportId(report),
      group_id: groupId,
      condition,
      center: reportWithinAnchor ? requestedCenter : report.location.coordinates,
      reports: [report]
    });
  }

  return incidents.map((incident) => {
    const incidentReports = incident.reports.sort((left, right) =>
      new Date(left.createdAt || 0).getTime() - new Date(right.createdAt || 0).getTime()
    );
    const reporters = new Set(incidentReports
      .map((report) => String(report.submitted_account_id || ''))
      .filter(Boolean));
    const confirmedReports = incidentReports.filter((report) =>
      report.verification_status === 'OFFICIALLY_VERIFIED' &&
      ['verified', 'in_progress'].includes(report.status)
    );
    const latestReport = incidentReports[incidentReports.length - 1];
    const latestConfirmedExpiry = confirmedReports
      .map(reportExpiry)
      .reduce((latest, expiry) => Math.max(latest, expiry), 0);
    const photos = incidentReports.flatMap((report) => report.photos || []);

    return {
      incident_id: incident.incident_id,
      condition: incident.condition,
      center: incident.center,
      report_count: incidentReports.length,
      reporter_count: reporters.size,
      is_confirmed: confirmedReports.length > 0,
      verification_status: confirmedReports.length > 0 ? 'OFFICIALLY_VERIFIED' : reporters.size >= 2 ? 'CORROBORATED' : 'UNVERIFIED',
      status: confirmedReports.some((report) => report.status === 'in_progress') ? 'in_progress' :
        confirmedReports.length > 0 ? 'verified' : latestReport.status,
      expires_at: confirmedReports.length > 0 && latestConfirmedExpiry
        ? new Date(latestConfirmedExpiry)
        : new Date(incidentReports.map(reportExpiry).reduce((latest, expiry) => Math.max(latest, expiry), 0)),
      first_reported_at: incidentReports[0].createdAt,
      last_reported_at: latestReport.createdAt,
      readable_address: getIncidentAddress(incidentReports),
      road_name: incidentReports.find((report) => report.road_name)?.road_name || '',
      location_name: incidentReports.find((report) => report.location_name)?.location_name || '',
      district: incidentReports.find((report) => report.district)?.district || '',
      severity: incidentReports.reduce((highest, report) => {
        const order = ['low', 'medium', 'high', 'critical'];
        return order.indexOf(report.severity) > order.indexOf(highest) ? report.severity : highest;
      }, 'low'),
      description: incidentReports.find((report) => report.description)?.description || '',
      trust_level: incidentReports.some((report) => report.trust_level === 'high')
        ? 'high'
        : incidentReports.some((report) => report.trust_level === 'medium') ? 'medium' : 'low',
      trust_reasons: [...new Set(incidentReports.flatMap((report) => report.trust_reasons || []))],
      review_flags: [...new Set(incidentReports.flatMap((report) => report.review_flags || []))],
      source: confirmedReports[0]?.source || incidentReports[0].source,
      affected_segment: confirmedReports.find((report) => report.affected_segment?.coordinates?.length >= 2)?.affected_segment ||
        incidentReports.find((report) => report.affected_segment?.coordinates?.length >= 2)?.affected_segment,
      expected_resolution_at: confirmedReports[0]?.expected_resolution_at,
      photos,
      report_details: incidentReports.map((report) => ({
        reported_at: report.createdAt,
        note: report.description || '',
        photos: report.photos || []
      })),
      report_ids: incidentReports.map(reportId)
    };
  });
};

const publicIncidentSummary = (incident) => ({
  _id: incident.incident_id,
  incident_id: incident.incident_id,
  location: { type: 'Point', coordinates: incident.center },
  location_name: incident.location_name,
  readable_address: incident.readable_address,
  district: incident.district,
  road_name: incident.road_name,
  condition: incident.condition,
  severity: incident.severity,
  description: incident.description,
  status: incident.status,
  verification_status: incident.verification_status,
  is_confirmed: incident.is_confirmed,
  reporter_count: incident.reporter_count,
  citizen_message_ar: `بلّغ ${incident.reporter_count} أشخاص عن مشكلة هنا`,
  citizen_status_ar: incident.is_confirmed ? 'مؤكد من الإدارة' : 'غير مؤكد',
  source: incident.source,
  affected_segment: incident.affected_segment,
  expected_resolution_at: incident.expected_resolution_at,
  createdAt: incident.first_reported_at,
  updatedAt: incident.last_reported_at,
  expires_at: incident.expires_at
});

module.exports = {
  INCIDENT_GROUP_DISTANCE_METERS,
  groupRoadReportIncidents,
  publicIncidentSummary,
  reportIsOpen
};
