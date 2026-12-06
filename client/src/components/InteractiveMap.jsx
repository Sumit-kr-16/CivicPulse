import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function InteractiveMap({
  complaints = [],
  center = [19.0760, 72.8777],
  zoom = 13,
  pickerMode = false,
  selectedLocation = null,
  onLocationSelect = null,
  height = '350px',
  darkMode = false
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerGroupRef = useRef(null);
  const tileLayerRef = useRef(null);

  // Use explicit darkMode prop or detect from document element classList
  const isDark = Boolean(darkMode) || (typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      if (mapContainerRef.current && mapContainerRef.current._leaflet_id) {
        delete mapContainerRef.current._leaflet_id;
      }

      const map = L.map(mapContainerRef.current, {
        center: selectedLocation ? [selectedLocation.lat, selectedLocation.lng] : center,
        zoom: zoom,
        zoomControl: true,
        scrollWheelZoom: true
      });

      tileLayerRef.current = L.tileLayer(OSM_TILE_URL, {
        maxZoom: 19,
        subdomains: ['a', 'b', 'c'],
        attribution: OSM_ATTRIBUTION
      }).addTo(map);

      mapInstanceRef.current = map;
      markerGroupRef.current = L.layerGroup().addTo(map);

      // Handle map click in picker mode
      if (pickerMode && onLocationSelect) {
        map.on('click', e => {
          onLocationSelect({
            lat: Number(e.latlng.lat.toFixed(6)),
            lng: Number(e.latlng.lng.toFixed(6))
          });
        });
      }

      setTimeout(() => mapInstanceRef.current?.invalidateSize(), 100);
      setTimeout(() => mapInstanceRef.current?.invalidateSize(), 350);
    }

    const ro = new ResizeObserver(() => {
      mapInstanceRef.current?.invalidateSize();
    });
    ro.observe(mapContainerRef.current);

    return () => {
      ro.disconnect();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        tileLayerRef.current = null;
      }
    };
  }, []);

  // Re-sync map viewport on Dark/Light toggle (CSS filter handles dark theme without wiping tiles)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const t1 = setTimeout(() => {
      mapInstanceRef.current?.invalidateSize();
    }, 60);
    const t2 = setTimeout(() => {
      mapInstanceRef.current?.invalidateSize();
    }, 250);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isDark]);

  // Pan/zoom when center or height changes
  useEffect(() => {
    if (mapInstanceRef.current) {
      if (!pickerMode && Array.isArray(center) && center.length === 2) {
        mapInstanceRef.current.setView(center, zoom);
      }
      setTimeout(() => {
        mapInstanceRef.current?.invalidateSize();
      }, 150);
    }
  }, [height, center?.[0], center?.[1], zoom, pickerMode]);

  // Update markers
  useEffect(() => {
    if (!mapInstanceRef.current || !markerGroupRef.current) return;

    markerGroupRef.current.clearLayers();

    // In picker mode, show draggable pin
    if (pickerMode && selectedLocation) {
      const pinIcon = L.divIcon({
        className: 'custom-picker-pin',
        html: `
          <div style="position:relative; width:36px; height:36px; display:flex; align-items:center; justify-content:center;">
            <div style="position:absolute; width:14px; height:14px; background:#0284c7; border-radius:50%; box-shadow:0 0 0 4px rgba(2,132,199,0.3); animation:pulse 2s infinite;"></div>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="#0284c7" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 4px 6px rgba(0,0,0,0.3));">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
              <circle cx="12" cy="10" r="3" fill="#ffffff"></circle>
            </svg>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 36]
      });

      const marker = L.marker([selectedLocation.lat, selectedLocation.lng], {
        icon: pinIcon,
        draggable: true
      }).addTo(markerGroupRef.current);

      marker.on('dragend', e => {
        const pos = e.target.getLatLng();
        if (onLocationSelect) {
          onLocationSelect({
            lat: Number(pos.lat.toFixed(6)),
            lng: Number(pos.lng.toFixed(6))
          });
        }
      });

      mapInstanceRef.current.panTo([selectedLocation.lat, selectedLocation.lng]);
      return;
    }

    // In viewer mode, render crisis impact zones + priority/status pins
    const approxDistMeters = (lat1, lon1, lat2, lon2) => {
      const dLat = (lat2 - lat1) * 111000;
      const dLon = (lon2 - lon1) * 111000 * Math.cos((lat1 * Math.PI) / 180);
      return Math.sqrt(dLat * dLat + dLon * dLon);
    };

    const activeList = complaints.filter(
      c => c.latitude && c.longitude && c.status !== 'Resolved' && c.status !== 'Rejected'
    );

    complaints.forEach(item => {
      if (!item.latitude || !item.longitude) return;

      const isResolved = item.status === 'Resolved';
      const isRejected = item.status === 'Rejected';
      const nearbyActiveCount = activeList.filter(
        other => approxDistMeters(item.latitude, item.longitude, other.latitude, other.longitude) <= 500
      ).length;

      const sev = (item.severity || 'Medium').toLowerCase();
      let color = '#eab308'; // Yellow - Medium Priority
      let radius = 200;
      let fillOpacity = 0.16;
      let zoneLabel = 'MEDIUM PRIORITY';

      if (isResolved) {
        color = '#10b981'; // Green - Resolved
        radius = 80;
        fillOpacity = 0.12;
        zoneLabel = 'RESOLVED & VERIFIED';
      } else if (isRejected) {
        color = '#64748b'; // Slate - Rejected
        radius = 60;
        fillOpacity = 0.1;
        zoneLabel = 'CLOSED / REJECTED';
      } else if (sev === 'critical' || nearbyActiveCount >= 2) {
        color = '#ef4444'; // Red - Critical Crisis (Solve Fast / High Crowd Impact)
        radius = 450;
        fillOpacity = 0.22;
        zoneLabel = nearbyActiveCount >= 2 && sev !== 'critical'
          ? `CRISIS HOTSPOT (${nearbyActiveCount} NEARBY)`
          : 'CRITICAL CRISIS — SOLVE FAST';
      } else if (sev === 'high') {
        color = '#f97316'; // Orange - High Priority
        radius = 300;
        fillOpacity = 0.18;
        zoneLabel = 'HIGH PRIORITY — URGENT';
      } else if (sev === 'low') {
        color = '#0ea5e9'; // Blue - Low Priority
        radius = 120;
        fillOpacity = 0.14;
        zoneLabel = 'LOW PRIORITY — ROUTINE';
      }

      // Shaded Impact Area Circle
      L.circle([item.latitude, item.longitude], {
        radius,
        color,
        fillColor: color,
        fillOpacity,
        weight: sev === 'critical' || nearbyActiveCount >= 2 ? 2.5 : 1.5,
        dashArray: isResolved ? '4 4' : null
      }).addTo(markerGroupRef.current);

      const iconHtml = `
        <div style="position:relative; width:32px; height:32px; display:flex; align-items:center; justify-content:center;">
          ${!isResolved && !isRejected && (sev === 'critical' || nearbyActiveCount >= 2)
            ? `<div style="position:absolute; width:26px; height:26px; background:${color}; opacity:0.35; border-radius:50%; animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></div>`
            : ''}
          <svg width="30" height="30" viewBox="0 0 24 24" fill="${color}" stroke="#ffffff" stroke-width="2" style="filter:drop-shadow(0 3px 5px rgba(0,0,0,0.35)); position:relative;">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
            <circle cx="12" cy="10" r="3" fill="#ffffff"></circle>
          </svg>
        </div>
      `;

      const markerIcon = L.divIcon({
        className: 'complaint-pin',
        html: iconHtml,
        iconSize: [32, 32],
        iconAnchor: [16, 30]
      });

      const escapeHtml = val =>
        String(val ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');

      const popupBg = isDark ? '#0f172a' : '#ffffff';
      const popupText = isDark ? '#f8fafc' : '#0f172a';
      const popupMuted = isDark ? '#94a3b8' : '#64748b';

      const officeLine = item.routedOffice
        ? `<div style="font-size:10px; color:#0284c7; margin-top:4px; font-weight:600;">Office: ${escapeHtml(item.routedOffice.name)} (${item.routedOffice.distanceMeters ?? Math.round((item.routedOffice.distanceKm || 0) * 1000)}m)</div>`
        : '';

      const popupContent = `
        <div style="font-family:'Plus Jakarta Sans',sans-serif; min-width:220px; padding:4px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; margin-bottom:4px;">
            <span style="font-size:10px; font-weight:800; padding:2px 6px; border-radius:999px; background:${color}22; color:${color}; border:1px solid ${color}55;">${escapeHtml(zoneLabel)}</span>
            <span style="font-size:10px; font-weight:700; color:${popupMuted};">${escapeHtml(item.id)}</span>
          </div>
          <div style="font-size:13px; font-weight:700; color:${popupText}; margin-bottom:4px;">${escapeHtml(item.issueTitle)}</div>
          <div style="display:flex; align-items:center; gap:6px; margin-bottom:4px;">
            <span style="font-size:11px; font-weight:600; color:${color};">Status: ${escapeHtml(item.status)}</span>
            <span style="font-size:11px; color:${popupMuted};">• Impact Radius: ${radius}m</span>
          </div>
          <div style="font-size:11px; color:${popupMuted}; font-family:monospace;">GPS: ${item.latitude.toFixed(5)}°N, ${item.longitude.toFixed(5)}°E</div>
          ${officeLine}
        </div>
      `;

      L.marker([item.latitude, item.longitude], { icon: markerIcon })
        .bindPopup(popupContent)
        .addTo(markerGroupRef.current);
    });
  }, [complaints, selectedLocation, pickerMode, isDark]);

  return (
    <div
      ref={mapContainerRef}
      style={{ height, width: '100%' }}
      className={`rounded-xl overflow-hidden border shadow-inner ${
        isDark ? 'civicpulse-dark-map border-slate-800' : 'border-slate-200'
      }`}
    />
  );
}
