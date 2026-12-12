import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { authService } from '../services/authService';
import MainLayout from './MainLayout';
import LocationPreview from './LocationPreview';
import '../styles/AdminReviewDashboard.css';
import { useTranslation } from 'react-i18next';

const API_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

interface MissingPerson {
  _id: string;
  case_number: string;
  full_name: string;
  age: number;
  gender: string;
  last_seen_location: {
    address: string;
    lat: number;
    lng: number;
  };
  last_seen_date: string;
  photo_url?: string;
  description: string;
  verification_status: 'pending' | 'verified' | 'rejected';
  public_visibility: boolean;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'missing' | 'found' | 'deceased';
  created_at: string;
  submitted_from_ip?: string;
  approval_history: ApprovalHistoryEntry[];
  reporter_name?: string;
  reporter_phone?: string;
}

interface ApprovalHistoryEntry {
  action: string;
  performed_by: {
    user_id: string;
    username: string;
    role: string;
  };
  reason: string;
  timestamp: string;
}

const AdminReviewDashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === 'en' ? 'en-US' : 'ar-EG';
  const formatNumber = (value: number) => new Intl.NumberFormat(locale).format(value);
  const [reports, setReports] = useState<MissingPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReport, setSelectedReport] = useState<MissingPerson | null>(null);
  const [selectedReports, setSelectedReports] = useState<Set<string>>(new Set());
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  
  // Filters
  const [statusFilter, setStatusFilter] = useState<'pending' | 'verified' | 'rejected' | 'all'>('pending');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [limit] = useState(20);

  useEffect(() => {
    fetchReports();
  }, [statusFilter, priorityFilter, currentPage]);

  const fetchReports = async () => {
    setLoading(true);
    try {
      const token = authService.getToken();
      const skip = (currentPage - 1) * limit;
      
      const params: any = {
        limit,
        skip,
      };
      
      if (statusFilter !== 'all') {
        params.verification_status = statusFilter;
      }
      
      if (priorityFilter !== 'all') {
        params.priority = priorityFilter;
      }

      const response = await axios.get(`${API_URL}/api/missing-persons`, {
        params,
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      if (response.data.success) {
        setReports(response.data.data);
        setTotalCount(response.data.pagination.total);
      }
    } catch (error) {
      console.error('Error fetching reports:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (reportId: string, notes: string = '') => {
    setActionLoading(true);
    try {
      const token = authService.getToken();
      const response = await axios.post(
        `${API_URL}/api/missing-persons/${reportId}/approve`,
        { notes },
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (response.data.success) {
        alert(t('admin.review.approved'));
        fetchReports();
        setShowDetailModal(false);
        setSelectedReport(null);
      }
    } catch (error: any) {
      console.error('Error approving report:', error);
      const code = axios.isAxiosError(error) ? error.response?.data?.messageCode || error.response?.data?.code : undefined;
      alert(typeof code === 'string' ? t(`server.${code}`, { defaultValue: t('admin.review.approveError') }) : t('admin.review.approveError'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async (reportId: string, reason: string) => {
    if (!reason.trim()) {
      alert(t('admin.review.reasonRequired'));
      return;
    }

    setActionLoading(true);
    try {
      const token = authService.getToken();
      const response = await axios.post(
        `${API_URL}/api/missing-persons/${reportId}/reject`,
        { reason },
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      if (response.data.success) {
        alert(t('admin.review.rejected'));
        fetchReports();
        setShowDetailModal(false);
        setSelectedReport(null);
      }
    } catch (error: any) {
      console.error('Error rejecting report:', error);
      const code = axios.isAxiosError(error) ? error.response?.data?.messageCode || error.response?.data?.code : undefined;
      alert(typeof code === 'string' ? t(`server.${code}`, { defaultValue: t('admin.review.rejectError') }) : t('admin.review.rejectError'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleBulkApprove = async () => {
    if (selectedReports.size === 0) {
      alert(t('admin.review.selectForApproval'));
      return;
    }

    if (!confirm(t('admin.review.confirmBulkApprove', { count: formatNumber(selectedReports.size) }))) {
      return;
    }

    setActionLoading(true);
    const errors: string[] = [];

    for (const reportId of Array.from(selectedReports)) {
      try {
        await handleApprove(reportId, t('admin.review.bulkApprovedNote'));
      } catch (error) {
        errors.push(reportId);
      }
    }

    if (errors.length > 0) {
      alert(t('admin.review.bulkFailed', { count: formatNumber(errors.length) }));
    } else {
      alert(t('admin.review.bulkApproved', { count: formatNumber(selectedReports.size) }));
    }

    setSelectedReports(new Set());
    setActionLoading(false);
    fetchReports();
  };

  const handleBulkReject = async () => {
    if (selectedReports.size === 0) {
      alert(t('admin.review.selectForRejection'));
      return;
    }

    const reason = prompt(t('admin.review.rejectionReasonPrompt'));
    if (!reason || !reason.trim()) {
      return;
    }

    if (!confirm(t('admin.review.confirmBulkReject', { count: formatNumber(selectedReports.size) }))) {
      return;
    }

    setActionLoading(true);
    const errors: string[] = [];

    for (const reportId of Array.from(selectedReports)) {
      try {
        await handleReject(reportId, reason);
      } catch (error) {
        errors.push(reportId);
      }
    }

    if (errors.length > 0) {
      alert(t('admin.review.bulkFailed', { count: formatNumber(errors.length) }));
    } else {
      alert(t('admin.review.bulkRejected', { count: formatNumber(selectedReports.size) }));
    }

    setSelectedReports(new Set());
    setActionLoading(false);
    fetchReports();
  };

  const toggleReportSelection = (reportId: string) => {
    const newSelection = new Set(selectedReports);
    if (newSelection.has(reportId)) {
      newSelection.delete(reportId);
    } else {
      newSelection.add(reportId);
    }
    setSelectedReports(newSelection);
  };

  const toggleSelectAll = () => {
    if (selectedReports.size === reports.length) {
      setSelectedReports(new Set());
    } else {
      setSelectedReports(new Set(reports.map(r => r._id)));
    }
  };

  const filteredReports = reports.filter(report => {
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      return (
        report.full_name.toLowerCase().includes(query) ||
        report.case_number.toLowerCase().includes(query) ||
        report.last_seen_location.address.toLowerCase().includes(query)
      );
    }
    return true;
  });

  const totalPages = Math.ceil(totalCount / limit);

  return (
    <MainLayout>
      <div className="admin-review-dashboard">
      <div className="dashboard-header">
        <h1>{t('admin.review.title')}</h1>
        <div className="header-stats">
          <div className="stat-card">
            <span className="stat-number">{formatNumber(totalCount)}</span>
            <span className="stat-label">{t('admin.incidents.totalReports')}</span>
          </div>
          <div className="stat-card pending">
            <span className="stat-number">{formatNumber(reports.filter(r => r.verification_status === 'pending').length)}</span>
            <span className="stat-label">{t('admin.hazards.status.pending')}</span>
          </div>
        </div>
      </div>

      <div className="dashboard-controls">
        <div className="filters">
          <div className="filter-group">
            <label>{t('admin.incidents.statusLabel')}:</label>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)}>
              <option value="pending">{t('admin.hazards.status.pending')}</option>
              <option value="verified">{t('admin.hazards.status.verified')}</option>
              <option value="rejected">{t('admin.hazards.status.rejected')}</option>
              <option value="all">{t('admin.review.all')}</option>
            </select>
          </div>

          <div className="filter-group">
            <label>{t('admin.incidents.priorityLabel')}:</label>
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="all">{t('admin.review.all')}</option>
              <option value="critical">{t('admin.missingVerification.priorityValue.critical')}</option>
              <option value="high">{t('admin.missingVerification.priorityValue.high')}</option>
              <option value="medium">{t('admin.missingVerification.priorityValue.medium')}</option>
              <option value="low">{t('admin.missingVerification.priorityValue.low')}</option>
            </select>
          </div>

          <div className="filter-group search">
            <label>{t('admin.review.search')}:</label>
            <input
              type="text"
              placeholder={t('admin.review.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {selectedReports.size > 0 && (
          <div className="bulk-actions">
            <span className="selection-count">{t('admin.review.selected', { count: formatNumber(selectedReports.size) })}</span>
            <button 
              className="btn-bulk-approve" 
              onClick={handleBulkApprove}
              disabled={actionLoading}
            >
              {t('admin.review.approveSelected')}
            </button>
            <button 
              className="btn-bulk-reject" 
              onClick={handleBulkReject}
              disabled={actionLoading}
            >
              {t('admin.review.rejectSelected')}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="loading-state">
          <div className="spinner"></div>
          <p>{t('admin.incidents.loading')}</p>
        </div>
      ) : (
        <>
          <div className="reports-table-container">
            <table className="reports-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      checked={selectedReports.size === reports.length && reports.length > 0}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th>{t('admin.missingVerification.case')} #</th>
                  <th>{t('admin.review.photo')}</th>
                  <th>{t('admin.missingVerification.name')}</th>
                  <th>{t('admin.review.ageGender')}</th>
                  <th>{t('admin.missingVerification.lastSeen')}</th>
                  <th>{t('admin.incidents.statusLabel')}</th>
                  <th>{t('admin.incidents.priorityLabel')}</th>
                  <th>{t('admin.incidents.submitted')}</th>
                  <th>{t('admin.review.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredReports.map(report => (
                  <tr key={report._id} className={`status-${report.verification_status}`}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedReports.has(report._id)}
                        onChange={() => toggleReportSelection(report._id)}
                      />
                    </td>
                    <td className="case-number">{report.case_number}</td>
                    <td className="photo-cell">
                      {report.photo_url ? (
                        <img src={report.photo_url} alt={report.full_name} className="report-thumbnail" />
                      ) : (
                        <div className="no-photo">{t('admin.review.noPhoto')}</div>
                      )}
                    </td>
                    <td className="name-cell">{report.full_name}</td>
                    <td>{formatNumber(report.age)} / {t(`admin.missingVerification.gender.${report.gender}`, { defaultValue: report.gender })}</td>
                    <td className="location-cell">
                      <LocationPreview location={report.last_seen_location} className="w-56" />
                      <small>{new Date(report.last_seen_date).toLocaleDateString(locale)}</small>
                    </td>
                    <td>
                      <span className={`status-badge status-${report.verification_status}`}>
                        {t(`admin.hazards.status.${report.verification_status}`)}
                      </span>
                    </td>
                    <td>
                      <span className={`priority-badge priority-${report.priority}`}>
                        {t(`admin.missingVerification.priorityValue.${report.priority}`)}
                      </span>
                    </td>
                    <td className="date-cell">
                      {new Date(report.created_at).toLocaleDateString(locale)}
                      <br />
                      <small>{new Date(report.created_at).toLocaleTimeString(locale)}</small>
                    </td>
                    <td className="actions-cell">
                      <button
                        className="btn-view-details"
                        onClick={() => {
                          setSelectedReport(report);
                          setShowDetailModal(true);
                        }}
                      >
                        {t('admin.review.viewDetails')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="pagination">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                {t('admin.review.previous')}
              </button>
              <span className="page-info">
                {t('admin.review.pageOf', { current: formatNumber(currentPage), total: formatNumber(totalPages) })}
              </span>
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
              >
                {t('admin.review.next')}
              </button>
            </div>
          )}
        </>
      )}

      {showDetailModal && selectedReport && (
        <MissingPersonDetailModal
          report={selectedReport}
          onClose={() => {
            setShowDetailModal(false);
            setSelectedReport(null);
          }}
          onApprove={handleApprove}
          onReject={handleReject}
          actionLoading={actionLoading}
        />
      )}
      </div>
    </MainLayout>
  );
};

interface DetailModalProps {
  report: MissingPerson;
  onClose: () => void;
  onApprove: (id: string, notes: string) => void;
  onReject: (id: string, reason: string) => void;
  actionLoading: boolean;
}

const MissingPersonDetailModal: React.FC<DetailModalProps> = ({
  report,
  onClose,
  onApprove,
  onReject,
  actionLoading
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === 'en' ? 'en-US' : 'ar-EG';
  const formatNumber = (value: number) => new Intl.NumberFormat(locale).format(value);
  const [notes, setNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content detail-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>&times;</button>
        
        <h2>{t('admin.review.details')}</h2>
        
        <div className="detail-grid">
          <div className="detail-main">
            <div className="detail-section">
              <h3>{t('admin.missingVerification.personInformation')}</h3>
              <div className="info-row">
                <label>{t('admin.review.caseNumber')}:</label>
                <span className="case-number-large">{report.case_number}</span>
              </div>
              <div className="info-row">
                <label>{t('admin.review.fullName')}:</label>
                <span>{report.full_name}</span>
              </div>
              <div className="info-row">
                <label>{t('admin.review.ageGender')}:</label>
                <span>{formatNumber(report.age)} {t('admin.review.years')} / {t(`admin.missingVerification.gender.${report.gender}`, { defaultValue: report.gender })}</span>
              </div>
              <div className="info-row">
                <label>{t('admin.missingVerification.description')}:</label>
                <p className="description-text">{report.description}</p>
              </div>
            </div>

            <div className="detail-section">
              <h3>{t('admin.review.lastSeenInformation')}</h3>
              <div className="info-row">
                <label>{t('admin.missingVerification.location')}:</label>
                <span>{report.last_seen_location.address}</span>
              </div>
              <div className="info-row">
                <label>{t('admin.missingVerification.date')}:</label>
                <span>{new Date(report.last_seen_date).toLocaleString(locale)}</span>
              </div>
              <LocationPreview location={report.last_seen_location} className="max-w-sm" />
            </div>

            <div className="detail-section">
              <h3>{t('admin.review.reportStatus')}</h3>
              <div className="info-row">
                <label>{t('admin.missingVerification.pendingVerification')}:</label>
                <span className={`status-badge status-${report.verification_status}`}>
                  {t(`admin.hazards.status.${report.verification_status}`)}
                </span>
              </div>
              <div className="info-row">
                <label>{t('admin.missingVerification.priority')}:</label>
                <span className={`priority-badge priority-${report.priority}`}>
                  {t(`admin.missingVerification.priorityValue.${report.priority}`)}
                </span>
              </div>
              <div className="info-row">
                <label>{t('admin.review.publicVisibility')}:</label>
                <span>{report.public_visibility ? t('citizen.home.yes') : t('citizen.home.no')}</span>
              </div>
              <div className="info-row">
                <label>{t('admin.review.submittedFromIp')}:</label>
                <span>{report.submitted_from_ip || t('admin.review.notAvailable')}</span>
              </div>
            </div>

            <div className="detail-section">
              <h3>{t('admin.missingVerification.reporterInformation')}</h3>
              <div className="info-row">
                <label>{t('admin.missingVerification.name')}:</label>
                <span>{report.reporter_name || t('admin.review.anonymous')}</span>
              </div>
              <div className="info-row">
                <label>{t('admin.missingVerification.phone')}:</label>
                <span>{report.reporter_phone || t('admin.review.notProvided')}</span>
              </div>
            </div>
          </div>

          <div className="detail-sidebar">
            {report.photo_url && (
              <div className="detail-section">
                <h3>{t('admin.review.photo')}</h3>
                <img src={report.photo_url} alt={report.full_name} className="detail-photo" />
              </div>
            )}

            <div className="detail-section">
              <h3>{t('admin.review.approvalHistory')}</h3>
              <div className="approval-timeline">
                {report.approval_history && report.approval_history.length > 0 ? (
                  report.approval_history.map((entry, index) => (
                    <div key={index} className={`timeline-entry action-${entry.action}`}>
                      <div className="timeline-marker"></div>
                      <div className="timeline-content">
                        <div className="timeline-action">{t(`admin.review.action.${entry.action.toLowerCase()}`, { defaultValue: t('admin.review.unknownAction') })}</div>
                        <div className="timeline-user">
                          {t('admin.review.performedBy', { username: entry.performed_by.username, role: t(`admin.review.role.${entry.performed_by.role}`, { defaultValue: t('admin.review.unknownRole') }) })}
                        </div>
                        <div className="timeline-reason">{entry.reason}</div>
                        <div className="timeline-date">
                          {new Date(entry.timestamp).toLocaleString(locale)}
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="no-history">{t('admin.review.noHistory')}</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {report.verification_status === 'pending' && (
          <div className="modal-actions">
            {!showRejectForm ? (
              <>
                <div className="approve-section">
                  <label>{t('admin.review.approvalNotes')}:</label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t('admin.review.approvalNotesPlaceholder')}
                    rows={3}
                  />
                </div>
                <div className="action-buttons">
                  <button
                    className="btn-approve-large"
                    onClick={() => onApprove(report._id, notes)}
                    disabled={actionLoading}
                  >
                    {actionLoading ? t('admin.review.processing') : `✓ ${t('admin.review.approveReport')}`}
                  </button>
                  <button
                    className="btn-reject-large"
                    onClick={() => setShowRejectForm(true)}
                    disabled={actionLoading}
                  >
                    ✗ {t('admin.review.rejectReport')}
                  </button>
                </div>
              </>
            ) : (
              <div className="reject-section">
                <label>{t('admin.review.rejectionReasonRequired')}:</label>
                <textarea
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder={t('admin.review.rejectionReasonPlaceholder')}
                  rows={4}
                  required
                />
                <div className="action-buttons">
                  <button
                    className="btn-confirm-reject"
                    onClick={() => onReject(report._id, rejectionReason)}
                    disabled={actionLoading || !rejectionReason.trim()}
                  >
                    {actionLoading ? t('admin.review.processing') : t('admin.missingVerification.confirmRejection')}
                  </button>
                  <button
                    className="btn-cancel"
                    onClick={() => {
                      setShowRejectForm(false);
                      setRejectionReason('');
                    }}
                    disabled={actionLoading}
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminReviewDashboard;
