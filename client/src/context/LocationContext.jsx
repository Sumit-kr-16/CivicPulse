import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../utils/api';

const LocationContext = createContext(null);

const DEFAULT_PRESETS = [
  { id: 'gujarat_surat', label: 'Surat, Gujarat', state: 'Gujarat', city: 'Surat', shardId: 'shard_west', lat: 21.1702, lng: 72.8311 },
  { id: 'gujarat_ahmedabad', label: 'Ahmedabad, Gujarat', state: 'Gujarat', city: 'Ahmedabad', shardId: 'shard_west', lat: 23.0225, lng: 72.5714 },
  { id: 'maharashtra_mumbai', label: 'Mumbai, Maharashtra', state: 'Maharashtra', city: 'Mumbai', shardId: 'shard_west', lat: 19.0761, lng: 72.8774 },
  { id: 'karnataka_bengaluru', label: 'Bengaluru, Karnataka', state: 'Karnataka', city: 'Bengaluru', shardId: 'shard_south', lat: 12.9716, lng: 77.5946 },
  { id: 'delhi_ncr', label: 'New Delhi, Delhi NCR', state: 'Delhi', city: 'New Delhi', shardId: 'shard_north', lat: 28.6139, lng: 77.2090 },
  { id: 'wb_kolkata', label: 'Kolkata, West Bengal', state: 'West Bengal', city: 'Kolkata', shardId: 'shard_east', lat: 22.5726, lng: 88.3639 },
  { id: 'mp_bhopal', label: 'Bhopal, Madhya Pradesh', state: 'Madhya Pradesh', city: 'Bhopal', shardId: 'shard_central', lat: 23.2599, lng: 77.4126 }
];

function inferShardFromCoords(lat, lng, state = '') {
  const s = state.toLowerCase();
  if (s.includes('gujarat') || s.includes('maharashtra') || s.includes('goa') || s.includes('rajasthan')) return 'shard_west';
  if (s.includes('karnataka') || s.includes('tamil') || s.includes('telangana') || s.includes('kerala') || s.includes('andhra')) return 'shard_south';
  if (s.includes('delhi') || s.includes('uttar pradesh') || s.includes('punjab') || s.includes('haryana')) return 'shard_north';
  if (s.includes('west bengal') || s.includes('odisha') || s.includes('bihar') || s.includes('assam')) return 'shard_east';
  if (s.includes('madhya pradesh') || s.includes('chhattisgarh')) return 'shard_central';

  if (lat >= 20.0 && lat <= 24.8 && lng >= 68.0 && lng <= 74.5) return 'shard_west';
  if (lat >= 15.6 && lat <= 22.0 && lng >= 72.5 && lng <= 78.0) return 'shard_west';
  if (lat < 16.5 && lng >= 74.0 && lng <= 84.8) return 'shard_south';
  if (lat >= 26.5) return 'shard_north';
  if (lng >= 83.0) return 'shard_east';
  return 'shard_central';
}

export function LocationProvider({ children }) {
  const [region, setRegion] = useState(() => {
    try {
      const saved = localStorage.getItem('civicpulse_region');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [presets, setPresets] = useState(DEFAULT_PRESETS);
  const [detecting, setDetecting] = useState(false);
  const [gpsError, setGpsError] = useState(null);
  const [showRegionPicker, setShowRegionPicker] = useState(false);

  useEffect(() => {
    api.getRegions()
      .then(data => {
        if (data?.presets?.length) setPresets(data.presets);
      })
      .catch(() => { });
  }, []);

  const saveRegion = nextRegion => {
    setRegion(nextRegion);
    localStorage.setItem('civicpulse_region', JSON.stringify(nextRegion));
    setShowRegionPicker(false);
    setGpsError(null);
  };

  const selectPreset = preset => {
    saveRegion({
      ...preset,
      source: 'manual'
    });
  };

  const detectGpsLocation = () => {
    if (!('geolocation' in navigator)) {
      setGpsError('Geolocation is not supported by your browser. Please select your city below.');
      return;
    }
    setDetecting(true);
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      async pos => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        let city = 'Current Location';
        let state = '';
        let label = `${lat.toFixed(3)}°N, ${lng.toFixed(3)}°E`;

        try {
          const res = await fetch(
            `/api/reverse-geocode?lat=${lat}&lon=${lng}&zoom=10`
          );
          if (res.ok) {
            const data = await res.json();
            const addr = data.address || {};
            city = addr.city || addr.town || addr.village || addr.state_district || city;
            state = addr.state || '';
            label = state ? `${city}, ${state}` : city;
          }
        } catch { }

        const shardId = inferShardFromCoords(lat, lng, state);
        saveRegion({
          id: `gps_${shardId}`,
          label,
          city,
          state,
          shardId,
          lat,
          lng,
          source: 'gps'
        });
        setDetecting(false);
      },
      err => {
        setDetecting(false);
        setGpsError(
          err.code === 1
            ? 'Location permission was denied. Please choose your city/region below.'
            : 'Unable to detect GPS right now. Please select your city/region below.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const clearRegion = () => {
    localStorage.removeItem('civicpulse_region');
    setRegion(null);
  };

  return (
    <LocationContext.Provider
      value={{
        region,
        presets,
        detecting,
        gpsError,
        showRegionPicker,
        setShowRegionPicker,
        detectGpsLocation,
        selectPreset,
        clearRegion
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useLocationContext() {
  return useContext(LocationContext);
}
