import React, { useEffect, useRef } from 'react';
import { MapPin, Navigation, Building2, ShieldCheck, X } from 'lucide-react';
import { useLocationContext } from '../context/LocationContext';

const ZONE_LABELS = {
  shard_west: 'West Municipal Zone',
  shard_south: 'South Municipal Zone',
  shard_north: 'North Municipal Zone',
  shard_east: 'East Municipal Zone',
  shard_central: 'Central Municipal Zone'
};

export default function LocationGateModal({ allowClose = false }) {
  const {
    region,
    presets,
    detecting,
    gpsError,
    detectGpsLocation,
    selectPreset,
    setShowRegionPicker
  } = useLocationContext();

  const autoTriggeredRef = useRef(false);
  useEffect(() => {
    if (!region && !allowClose && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      detectGpsLocation();
    }
  }, [region, allowClose]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl w-full max-w-lg overflow-hidden shadow-xl">
        {/* Official Tricolor Accent */}
        <div className="h-1 flex">
          <div className="flex-1 bg-[#FF9933]" />
          <div className="flex-1 bg-white" />
          <div className="flex-1 bg-[#138808]" />
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#0F2D52] text-white flex items-center justify-center flex-shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Select Your City / Municipal Jurisdiction
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Choose your city or state so your grievances are routed to the concerned Municipal Corporation.
                </p>
              </div>
            </div>
            {allowClose && region && (
              <button
                type="button"
                onClick={() => setShowRegionPicker(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Primary GPS Detection Button */}
          <button
            type="button"
            onClick={detectGpsLocation}
            disabled={detecting}
            className="w-full py-3 px-4 bg-[#0F2D52] hover:bg-[#163d6e] text-white font-semibold text-sm rounded-lg shadow-sm flex items-center justify-center gap-2 transition-colors"
          >
            {detecting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Detecting Current Location...</span>
              </>
            ) : (
              <>
                <Navigation className="w-4 h-4" />
                <span>Detect My Current Location (GPS)</span>
              </>
            )}
          </button>

          {gpsError && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              {gpsError}
            </div>
          )}

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
            <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Or Select City / State Manually
            </span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {presets.map(p => {
              const isSelected = region?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPreset(p)}
                  className={`p-3 rounded-lg border text-left transition-colors flex items-center justify-between ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-sky-900/30 border-[#0F2D52] dark:border-sky-400 text-slate-900 dark:text-white'
                      : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700 hover:border-slate-400 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold">{p.label}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {ZONE_LABELS[p.shardId] || p.state}
                    </p>
                  </div>
                  <Building2 className="w-4 h-4 text-[#0F2D52] dark:text-sky-400 flex-shrink-0" />
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-700">
            <ShieldCheck className="w-4 h-4 text-[#138808] flex-shrink-0" />
            <span>
              Complaints and map views are scoped to your selected municipal jurisdiction.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
