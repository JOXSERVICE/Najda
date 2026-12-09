export interface WaterLevelReading {
  station_name: string;
  river_name: string;
  water_level: number;
  previous_water_level: number;
  alert_status: 'MAJOR' | 'MINOR' | 'ALERT' | 'NORMAL';
  flood_score: number;
  rising_or_falling: string;
  rainfall_mm: number;
  remarks: string;
  timestamp: string;
}

export interface GaugingStation {
  name: string;
  river_name: string;
  lat_lng: [number, number];
  alert_level: number;
  minor_flood_level: number;
  major_flood_level: number;
}

export interface StationWithLevel {
  station: GaugingStation;
  latest_reading: WaterLevelReading;
}

export interface AlertSummary {
  alert_level: 'MAJOR' | 'MINOR' | 'ALERT' | 'NORMAL';
  count: number;
  stations: string[];
}

export const sriLankaFloodDataService = {
  async getStations(): Promise<GaugingStation[]> {
    return [];
  },

  async getLatestLevels(): Promise<WaterLevelReading[]> {
    return [];
  },

  async getActiveAlerts(): Promise<WaterLevelReading[]> {
    return [];
  },

  async getAlertSummary(): Promise<AlertSummary[]> {
    return [];
  },

  async getStation(stationName: string): Promise<StationWithLevel> {
    void stationName;
    return Promise.reject(new Error('Station data is not available yet.'));
  },

  async getStationHistory(stationName: string, limit: number = 50): Promise<WaterLevelReading[]> {
    void stationName;
    void limit;
    return [];
  }
};
