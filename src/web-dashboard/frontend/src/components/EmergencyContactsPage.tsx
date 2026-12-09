import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Phone, AlertTriangle, MapPin } from 'lucide-react';
import toast from 'react-hot-toast';
import CitizenNavbar from './CitizenNavbar';

const EGYPT_GOVERNORATES = [
  'Alexandria', 'Aswan', 'Asyut', 'Beheira', 'Beni Suef', 'Cairo',
  'Dakahlia', 'Damietta', 'Faiyum', 'Gharbia', 'Giza', 'Ismailia',
  'Kafr El Sheikh', 'Luxor', 'Matrouh', 'Minya', 'Monufia',
  'New Valley', 'North Sinai', 'Port Said', 'Qalyubia', 'Qena',
  'Red Sea', 'Sharqia', 'Sohag', 'South Sinai', 'Suez'
];

const EMERGENCY_NUMBERS = [
  { number: '122', label: 'Police', color: 'bg-blue-600', icon: '👮' },
  { number: '180', label: 'Civil Protection & Fire', color: 'bg-red-600', icon: '🚒' },
  { number: '123', label: 'Ambulance', color: 'bg-green-600', icon: '🚑' }
];

const UTILITY_NUMBERS = [
  { number: '129', label: 'Gas' },
  { number: '121', label: 'Electricity' },
  { number: '125', label: 'Water' }
];

const EmergencyContactsPage: React.FC = () => {
  const navigate = useNavigate();
  const [selectedDistrict, setSelectedDistrict] = useState<string>('Cairo');

  const handleCall = (number: string) => {
    window.location.href = `tel:${number}`;
    toast.success(`Dialing ${number}...`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-red-50">
      <CitizenNavbar />
      
      {/* Page Title Section */}
      <div className="bg-gradient-to-r from-red-600 to-red-700 text-white py-6 shadow-lg">
        <div className="container mx-auto px-4">
          <div className="flex items-center space-x-3">
            <Phone className="h-8 w-8" />
            <div>
              <h1 className="text-2xl font-bold">Emergency Contacts</h1>
              <p className="text-red-100 text-sm">24/7 Emergency Response Numbers</p>
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        {/* Emergency Statistics */}
        <div className="bg-white rounded-xl shadow-lg p-6 mb-8">
          <div className="flex items-center space-x-3 mb-6">
            <AlertTriangle className="h-7 w-7 text-red-600" />
            <h2 className="text-2xl font-bold text-gray-900">National Emergency Overview</h2>
          </div>
          
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="bg-red-50 rounded-lg p-4 text-center">
              <p className="text-sm text-gray-600 mb-1">🚨 Total SOS</p>
              <p className="text-sm font-bold text-red-600">No data available yet</p>
            </div>
            <div className="bg-orange-50 rounded-lg p-4 text-center">
              <p className="text-sm text-gray-600 mb-1">👥 Missing Persons</p>
              <p className="text-sm font-bold text-orange-600">No data available yet</p>
            </div>
            <div className="bg-green-50 rounded-lg p-4 text-center">
              <p className="text-sm text-gray-600 mb-1">✅ Rescued</p>
              <p className="text-sm font-bold text-green-600">No data available yet</p>
            </div>
            <div className="bg-purple-50 rounded-lg p-4 text-center">
              <p className="text-sm text-gray-600 mb-1">⚠️ Active Disasters</p>
              <p className="text-sm font-bold text-purple-600">No data available yet</p>
            </div>
            <div className="bg-blue-50 rounded-lg p-4 text-center">
              <p className="text-sm text-gray-600 mb-1">⛺ Relief Camps</p>
              <p className="text-sm font-bold text-blue-600">No data available yet</p>
            </div>
          </div>
        </div>

        {/* General Emergency Numbers */}
        <div className="bg-white rounded-xl shadow-lg p-6 mb-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-900">General Emergency Numbers</h2>
            <span className="text-sm text-gray-600">Egypt</span>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {EMERGENCY_NUMBERS.map((emergency) => (
              <button
                key={emergency.number}
                onClick={() => handleCall(emergency.number)}
                className={`${emergency.color} text-white rounded-xl p-4 md:p-6 hover:opacity-90 transition-all transform hover:scale-105 shadow-lg`}
              >
                <div className="text-center">
                  <div className="text-3xl md:text-4xl mb-2">{emergency.icon}</div>
                  <div className="text-3xl md:text-4xl font-bold mb-2">{emergency.number}</div>
                  <div className="text-base md:text-lg font-semibold">{emergency.label}</div>
                  <div className="text-xs md:text-sm mt-2 opacity-90">Tap to call</div>
                </div>
              </button>
            ))}
          </div>

          <div className="mt-6 p-4 bg-yellow-50 border-l-4 border-yellow-400 rounded">
            <p className="text-sm text-yellow-800">
              <strong>Important:</strong> For immediate life-threatening emergencies, call <strong>123</strong> for an ambulance or <strong>180</strong> for Civil Protection.
            </p>
          </div>
        </div>

        {/* Governorate Selection */}
        <div className="bg-white rounded-xl shadow-lg p-6 mb-8">
          <div className="flex items-center space-x-3 mb-6">
            <MapPin className="h-7 w-7 text-blue-600" />
            <h2 className="text-2xl font-bold text-gray-900">National Utility Emergency Numbers</h2>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Select Your Governorate
            </label>
            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              className="w-full md:w-1/2 px-4 py-3 border-2 border-gray-300 rounded-lg text-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            >
              {EGYPT_GOVERNORATES.map((governorate) => (
                <option key={governorate} value={governorate}>
                  {governorate}
                </option>
              ))}
            </select>
          </div>
          <p className="mb-4 text-sm text-gray-600">National services for {selectedDistrict}</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {UTILITY_NUMBERS.map(({ number, label }) => (
              <button
                key={number}
                onClick={() => handleCall(number)}
                className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg p-4 transition-colors flex items-center justify-between"
              >
                <div className="text-left">
                  <p className="text-sm opacity-90">{label}</p>
                  <p className="text-lg font-bold">{number}</p>
                </div>
                <Phone className="h-6 w-6" />
              </button>
            ))}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="bg-white rounded-xl shadow-lg p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Quick Actions</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              onClick={() => navigate('/citizen/sos')}
              className="bg-red-600 hover:bg-red-700 text-white rounded-lg p-4 transition-colors flex items-center justify-center space-x-2"
            >
              <AlertTriangle className="h-5 w-5" />
              <span className="font-semibold">Send SOS Signal</span>
            </button>
            <button
              onClick={() => navigate('/citizen/report')}
              className="bg-orange-600 hover:bg-orange-700 text-white rounded-lg p-4 transition-colors flex items-center justify-center space-x-2"
            >
              <AlertTriangle className="h-5 w-5" />
              <span className="font-semibold">Report Incident</span>
            </button>
            <button
              onClick={() => navigate('/citizen/map')}
              className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg p-4 transition-colors flex items-center justify-center space-x-2"
            >
              <MapPin className="h-5 w-5" />
              <span className="font-semibold">View Risk Map</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EmergencyContactsPage;
