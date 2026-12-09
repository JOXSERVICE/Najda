class ExternalDataService {
  async getFloodSupportSOS() {
    return { success: true, data: [], message: 'No data available yet' };
  }

  async getReliefData() {
    return {
      success: true,
      data: [],
      requests: [],
      contributions: [],
      message: 'No data available yet'
    };
  }

  async getEmergencyRequests() {
    return this.getReliefData();
  }

  async getNearbyContributions() {
    return this.getReliefData();
  }

  async searchReliefCamps() {
    return this.getReliefData();
  }

  async getCombinedEmergencyData(localSOS = []) {
    return {
      success: true,
      data: {
        local: localSOS,
        external: [],
        total: localSOS.length
      },
      metadata: {
        local_count: localSOS.length,
        external_count: 0
      }
    };
  }

  clearCache() {}

  getCacheStatus() {
    return {
      floodSupport: { cached: false, age_seconds: null, records: 0 },
      reliefData: { cached: false, age_seconds: null }
    };
  }
}

module.exports = new ExternalDataService();
