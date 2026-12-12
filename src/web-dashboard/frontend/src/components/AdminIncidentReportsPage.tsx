import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Filter, RefreshCw, Edit2, Trash2, CheckCircle, XCircle } from 'lucide-react';
import axios from 'axios';
import toast from 'react-hot-toast';
import MainLayout from './MainLayout';
import LocationPreview from './LocationPreview';
import { useTranslation } from 'react-i18next';

interface Location {
  lat: number;
  lng: number;
  address?: string;
  landmark?: string;
  city?: string;
  state?: string;
  country?: string;
}

interface Report {
  _id: string;
  user_id: string;
  type: 'food' | 'shelter' | 'medical' | 'danger';
  description: string;
  location: Location;
  status: 'pending' | 'acknowledged' | 'resolved';
  priority: 'low' | 'medium' | 'high';
  affected_people: number;
  timestamp: string;
  updated_at: string;
  source?: string; // 'mongodb' for our data
}

const AdminIncidentReportsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en-US' : 'ar-EG';
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({
    type: 'all',
    status: 'all',
    priority: 'all'
  });
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    status: '',
    priority: '',
    notes: ''
  });

  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

  const fetchReports = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.type !== 'all') params.append('type', filters.type);
      if (filters.status !== 'all') params.append('status', filters.status);
      if (filters.priority !== 'all') params.append('priority', filters.priority);
      params.append('limit', '100');

      const token = localStorage.getItem('token');
      const response = await axios.get(`${API_BASE_URL}/api/reports?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (response.data.success) {
        console.log(`✅ Loaded ${response.data.data.length} incident reports from MongoDB`);
        setReports(response.data.data);
      }
    } catch (error) {
      console.error('Error fetching reports:', error);
      toast.error(t('admin.incidents.loadError'));
    } finally {
      setLoading(false);
    }
  }, [filters, API_BASE_URL, t]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const handleEdit = (report: Report) => {
    setSelectedReport(report);
    setEditForm({
      status: report.status,
      priority: report.priority,
      notes: ''
    });
    setShowEditModal(true);
  };

  const handleUpdateReport = async () => {
    if (!selectedReport) return;

    try {
      const token = localStorage.getItem('token');
      const response = await axios.put(
        `${API_BASE_URL}/api/reports/${selectedReport._id}`,
        {
          status: editForm.status,
          priority: editForm.priority,
          notes: editForm.notes
        },
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );

      if (response.data.success) {
        toast.success(t('admin.incidents.updated'));
        setShowEditModal(false);
        fetchReports();
      }
    } catch (error) {
      console.error('Error updating report:', error);
      const code = axios.isAxiosError(error) ? error.response?.data?.messageCode || error.response?.data?.code : undefined;
      toast.error(typeof code === 'string' ? t(`server.${code}`, { defaultValue: t('admin.incidents.updateError') }) : t('admin.incidents.updateError'));
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!confirm(t('admin.incidents.confirmDelete'))) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const response = await axios.delete(
        `${API_BASE_URL}/api/reports/${reportId}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );

      if (response.data.success) {
        toast.success(t('admin.incidents.deleted'));
        fetchReports();
      }
    } catch (error) {
      console.error('Error deleting report:', error);
      const code = axios.isAxiosError(error) ? error.response?.data?.messageCode || error.response?.data?.code : undefined;
      toast.error(typeof code === 'string' ? t(`server.${code}`, { defaultValue: t('admin.incidents.deleteError') }) : t('admin.incidents.deleteError'));
    }
  };

  const getTypeIcon = (type: string) => {
    const icons: Record<string, string> = {
      food: '🍽️',
      shelter: '🏠',
      medical: '🏥',
      danger: '⚠️'
    };
    return icons[type] || '📝';
  };

  const getTypeColor = (type: string) => {
    const colors: Record<string, string> = {
      food: 'bg-orange-100 text-orange-800',
      shelter: 'bg-blue-100 text-blue-800',
      medical: 'bg-red-100 text-red-800',
      danger: 'bg-yellow-100 text-yellow-800'
    };
    return colors[type] || 'bg-gray-100 text-gray-800';
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      pending: 'bg-yellow-100 text-yellow-800',
      acknowledged: 'bg-blue-100 text-blue-800',
      resolved: 'bg-green-100 text-green-800'
    };
    return colors[status] || 'bg-gray-100 text-gray-800';
  };

  const getPriorityColor = (priority: string) => {
    const colors: Record<string, string> = {
      low: 'bg-green-100 text-green-800',
      medium: 'bg-yellow-100 text-yellow-800',
      high: 'bg-red-100 text-red-800'
    };
    return colors[priority] || 'bg-gray-100 text-gray-800';
  };

  const stats = {
    total: reports.length,
    pending: reports.filter(r => r.status === 'pending').length,
    food: reports.filter(r => r.type === 'food').length,
    shelter: reports.filter(r => r.type === 'shelter').length,
    medical: reports.filter(r => r.type === 'medical').length,
    danger: reports.filter(r => r.type === 'danger').length
  };

  return (
    <MainLayout>
      <div className="min-h-screen bg-gray-50">
        {/* Header */}
        <div className="bg-white border-b shadow-sm">
          <div className="container mx-auto px-4 py-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <FileText className="h-8 w-8 text-blue-600" />
                <div>
                  <h1 className="text-2xl font-bold text-gray-900">{t('admin.incidents.title')}</h1>
                  <p className="text-sm text-gray-600">{t('admin.incidents.subtitle')}</p>
                </div>
              </div>
              <button
                onClick={fetchReports}
                disabled={loading}
                className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} />
                <span>{t('common.refresh')}</span>
              </button>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 md:grid-cols-6 gap-4 mt-6">
              <div className="bg-blue-50 rounded-lg p-4">
                <p className="text-sm text-gray-600">{t('admin.incidents.totalReports')}</p>
                <p className="text-2xl font-bold text-blue-600">{stats.total}</p>
              </div>
              <div className="bg-yellow-50 rounded-lg p-4">
                <p className="text-sm text-gray-600">{t('admin.hazards.status.pending')}</p>
                <p className="text-2xl font-bold text-yellow-600">{stats.pending}</p>
              </div>
              <div className="bg-orange-50 rounded-lg p-4">
                <p className="text-sm text-gray-600">🍽️ {t('admin.incidents.type.food')}</p>
                <p className="text-2xl font-bold text-orange-600">{stats.food}</p>
              </div>
              <div className="bg-blue-50 rounded-lg p-4">
                <p className="text-sm text-gray-600">🏠 {t('admin.incidents.type.shelter')}</p>
                <p className="text-2xl font-bold text-blue-600">{stats.shelter}</p>
              </div>
              <div className="bg-red-50 rounded-lg p-4">
                <p className="text-sm text-gray-600">🏥 {t('admin.incidents.type.medical')}</p>
                <p className="text-2xl font-bold text-red-600">{stats.medical}</p>
              </div>
              <div className="bg-yellow-50 rounded-lg p-4">
                <p className="text-sm text-gray-600">⚠️ {t('admin.incidents.type.danger')}</p>
                <p className="text-2xl font-bold text-yellow-600">{stats.danger}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="container mx-auto px-4 py-4">
          <div className="bg-white rounded-lg shadow-sm p-4">
            <div className="flex items-center space-x-2 mb-4">
              <Filter className="h-5 w-5 text-gray-600" />
              <h3 className="font-semibold text-gray-900">{t('admin.incidents.filters')}</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.incidents.typeLabel')}</label>
                <select
                  value={filters.type}
                  onChange={(e) => setFilters({ ...filters, type: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">{t('admin.incidents.allTypes')}</option>
                  <option value="food">🍽️ {t('admin.incidents.type.food')}</option>
                  <option value="shelter">🏠 {t('admin.incidents.type.shelter')}</option>
                  <option value="medical">🏥 {t('admin.incidents.type.medical')}</option>
                  <option value="danger">⚠️ {t('admin.incidents.type.danger')}</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.incidents.statusLabel')}</label>
                <select
                  value={filters.status}
                  onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">{t('admin.incidents.allStatuses')}</option>
                  <option value="pending">{t('admin.hazards.status.pending')}</option>
                  <option value="acknowledged">{t('admin.incidents.status.acknowledged')}</option>
                  <option value="resolved">{t('admin.hazards.status.resolved')}</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.incidents.priorityLabel')}</label>
                <select
                  value={filters.priority}
                  onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">{t('admin.incidents.allPriorities')}</option>
                  <option value="low">{t('admin.incidents.priority.low')}</option>
                  <option value="medium">{t('admin.incidents.priority.medium')}</option>
                  <option value="high">{t('admin.incidents.priority.high')}</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Reports List */}
        <div className="container mx-auto px-4 pb-8">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <RefreshCw className="h-8 w-8 animate-spin text-blue-600" />
              <span className="ml-3 text-gray-600">{t('admin.incidents.loading')}</span>
            </div>
          ) : reports.length === 0 ? (
            <div className="bg-white rounded-lg shadow-sm p-12 text-center">
              <FileText className="h-16 w-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('admin.incidents.emptyTitle')}</h3>
              <p className="text-gray-600">{t('admin.incidents.emptyDescription')}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {reports.map((report) => (
                <div key={report._id} className="bg-white rounded-lg shadow-sm p-6 hover:shadow-md transition-shadow">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center space-x-3 mb-3">
                        <span className="text-3xl">{getTypeIcon(report.type)}</span>
                        <div>
                          <h3 className="text-lg font-semibold text-gray-900">
                            {t(`admin.incidents.type.${report.type}`)} {t('admin.incidents.request')}
                          </h3>
                          <p className="text-sm text-gray-500">
                            {t('admin.incidents.submitted')} {new Date(report.timestamp).toLocaleString(language)}
                          </p>
                        </div>
                      </div>

                      <p className="text-gray-700 mb-4">{report.description}</p>

                      <div className="flex flex-wrap gap-2 mb-4">
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getTypeColor(report.type)}`}>
                          {t(`admin.incidents.type.${report.type}`)}
                        </span>
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getStatusColor(report.status)}`}>
                          {t(`admin.incidents.status.${report.status}`)}
                        </span>
                        <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getPriorityColor(report.priority)}`}>
                          {t('admin.incidents.priorityValue', { priority: t(`admin.incidents.priority.${report.priority}`) })}
                        </span>
                        {report.affected_people > 0 && (
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-purple-100 text-purple-800">
                            {t('admin.incidents.peopleAffected', { count: report.affected_people })}
                          </span>
                        )}
                        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                          📡 MongoDB
                        </span>
                      </div>
                      <LocationPreview location={report.location} className="max-w-sm" />
                    </div>

                    <div className="flex flex-col space-y-2 ml-4">
                      <button
                        onClick={() => handleEdit(report)}
                        className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                      >
                        <Edit2 className="h-4 w-4" />
                        <span>{t('admin.incidents.edit')}</span>
                      </button>
                      <button
                        onClick={() => handleDeleteReport(report._id)}
                        className="flex items-center space-x-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>{t('admin.incidents.delete')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Edit Modal */}
        {showEditModal && selectedReport && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-900">{t('admin.incidents.editReport')}</h3>
                <button
                  onClick={() => setShowEditModal(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <XCircle className="h-6 w-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.incidents.statusLabel')}</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="pending">{t('admin.hazards.status.pending')}</option>
                    <option value="acknowledged">{t('admin.incidents.status.acknowledged')}</option>
                    <option value="resolved">{t('admin.hazards.status.resolved')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.incidents.priorityLabel')}</label>
                  <select
                    value={editForm.priority}
                    onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="low">{t('admin.incidents.priority.low')}</option>
                    <option value="medium">{t('admin.incidents.priority.medium')}</option>
                    <option value="high">{t('admin.incidents.priority.high')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.incidents.notes')}</label>
                  <textarea
                    value={editForm.notes}
                    onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                    rows={3}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder={t('admin.incidents.notesPlaceholder')}
                  />
                </div>
              </div>

              <div className="flex space-x-3 mt-6">
                <button
                  onClick={handleUpdateReport}
                  className="flex-1 flex items-center justify-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  <CheckCircle className="h-5 w-5" />
                  <span>{t('common.save')}</span>
                </button>
                <button
                  onClick={() => setShowEditModal(false)}
                  className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors"
                >
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
};

export default AdminIncidentReportsPage;
