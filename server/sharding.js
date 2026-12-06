// Regional Geo-Sharding, Uber H3 Hexagonal Spatial Indexing & Consistent Hashing Router
// Isolates citizen & officer queries by geographic region and locates the nearest municipal office
// using Uber's H3 hexagonal grid (Resolution 7 & Resolution 9) + exact meter distance & bearing.
import { latLngToCell, gridDisk, gridDistance } from 'h3-js';

export const REGIONAL_SHARDS = {
  shard_west: {
    id: 'shard_west',
    name: 'West India Shard (Gujarat, Maharashtra, Goa, Rajasthan)',
    states: ['Gujarat', 'Maharashtra', 'Goa', 'Rajasthan'],
    defaultCenter: [21.1702, 72.8311], // Surat / Gujarat-West
    bounds: { minLat: 15.5, maxLat: 29.5, minLng: 68.0, maxLng: 78.2 },
    nodes: ['west-node-01', 'west-node-02']
  },
  shard_south: {
    id: 'shard_south',
    name: 'South India Shard (Karnataka, Tamil Nadu, Telangana, Kerala, AP)',
    states: ['Karnataka', 'Tamil Nadu', 'Telangana', 'Kerala', 'Andhra Pradesh'],
    defaultCenter: [12.9716, 77.5946], // Bengaluru
    bounds: { minLat: 8.0, maxLat: 19.5, minLng: 74.0, maxLng: 84.8 },
    nodes: ['south-node-01', 'south-node-02']
  },
  shard_north: {
    id: 'shard_north',
    name: 'North India Shard (Delhi NCR, UP, Punjab, Haryana, UK)',
    states: ['Delhi', 'Uttar Pradesh', 'Punjab', 'Haryana', 'Uttarakhand', 'Himachal Pradesh'],
    defaultCenter: [28.6139, 77.2090], // New Delhi
    bounds: { minLat: 26.5, maxLat: 35.5, minLng: 73.5, maxLng: 84.5 },
    nodes: ['north-node-01', 'north-node-02']
  },
  shard_east: {
    id: 'shard_east',
    name: 'East & NE India Shard (West Bengal, Odisha, Bihar, Jharkhand, Assam)',
    states: ['West Bengal', 'Odisha', 'Bihar', 'Jharkhand', 'Assam'],
    defaultCenter: [22.5726, 88.3639], // Kolkata
    bounds: { minLat: 17.5, maxLat: 28.5, minLng: 83.0, maxLng: 97.5 },
    nodes: ['east-node-01', 'east-node-02']
  },
  shard_central: {
    id: 'shard_central',
    name: 'Central India Shard (Madhya Pradesh, Chhattisgarh)',
    states: ['Madhya Pradesh', 'Chhattisgarh'],
    defaultCenter: [23.2599, 77.4126], // Bhopal
    bounds: { minLat: 17.8, maxLat: 26.8, minLng: 74.0, maxLng: 84.4 },
    nodes: ['central-node-01', 'central-node-02']
  }
};

export const REGION_PRESETS = [
  { id: 'gujarat_surat', label: 'Surat, Gujarat', state: 'Gujarat', city: 'Surat', shardId: 'shard_west', lat: 21.1702, lng: 72.8311 },
  { id: 'gujarat_ahmedabad', label: 'Ahmedabad, Gujarat', state: 'Gujarat', city: 'Ahmedabad', shardId: 'shard_west', lat: 23.0225, lng: 72.5714 },
  { id: 'maharashtra_mumbai', label: 'Mumbai, Maharashtra', state: 'Maharashtra', city: 'Mumbai', shardId: 'shard_west', lat: 19.0761, lng: 72.8774 },
  { id: 'karnataka_bengaluru', label: 'Bengaluru, Karnataka', state: 'Karnataka', city: 'Bengaluru', shardId: 'shard_south', lat: 12.9716, lng: 77.5946 },
  { id: 'delhi_ncr', label: 'New Delhi, Delhi NCR', state: 'Delhi', city: 'New Delhi', shardId: 'shard_north', lat: 28.6139, lng: 77.2090 },
  { id: 'wb_kolkata', label: 'Kolkata, West Bengal', state: 'West Bengal', city: 'Kolkata', shardId: 'shard_east', lat: 22.5726, lng: 88.3639 },
  { id: 'mp_bhopal', label: 'Bhopal, Madhya Pradesh', state: 'Madhya Pradesh', city: 'Bhopal', shardId: 'shard_central', lat: 23.2599, lng: 77.4126 }
];

/**
 * Determine regional shard from coordinates (latitude, longitude) or state name.
 */
export function resolveShard({ latitude, longitude, state, address } = {}) {
  if (state) {
    const cleanState = state.toLowerCase();
    for (const shard of Object.values(REGIONAL_SHARDS)) {
      if (shard.states.some(s => cleanState.includes(s.toLowerCase()))) {
        return shard.id;
      }
    }
  }

  if (address) {
    const cleanAddr = address.toLowerCase();
    if (cleanAddr.includes('gujarat') || cleanAddr.includes('surat') || cleanAddr.includes('ahmedabad') || cleanAddr.includes('mumbai') || cleanAddr.includes('maharashtra')) {
      return 'shard_west';
    }
    if (cleanAddr.includes('bengaluru') || cleanAddr.includes('bangalore') || cleanAddr.includes('indiranagar') || cleanAddr.includes('karnataka') || cleanAddr.includes('chennai') || cleanAddr.includes('hyderabad')) {
      return 'shard_south';
    }
    if (cleanAddr.includes('delhi') || cleanAddr.includes('noida') || cleanAddr.includes('lucknow') || cleanAddr.includes('jaipur')) {
      return 'shard_north';
    }
    if (cleanAddr.includes('kolkata') || cleanAddr.includes('patna') || cleanAddr.includes('bhubaneswar')) {
      return 'shard_east';
    }
  }

  const lat = Number(latitude);
  const lng = Number(longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    // Specific disambiguation for West vs South vs North
    if (lat >= 20.0 && lat <= 24.8 && lng >= 68.0 && lng <= 74.5) return 'shard_west'; // Gujarat
    if (lat >= 15.6 && lat <= 22.0 && lng >= 72.5 && lng <= 78.0) return 'shard_west'; // Maharashtra
    if (lat < 16.5 && lng >= 74.0 && lng <= 84.8) return 'shard_south'; // Karnataka / South
    if (lat >= 26.5) return 'shard_north';
    if (lng >= 83.0) return 'shard_east';
    return 'shard_central';
  }

  return 'shard_west';
}

/**
 * Consistent-hash / round-robin node selector within a shard.
 */
let nodeCounter = 0;
export function pickShardNode(shardId) {
  const shard = REGIONAL_SHARDS[shardId] || REGIONAL_SHARDS.shard_west;
  const idx = nodeCounter++ % shard.nodes.length;
  return shard.nodes[idx];
}

/**
 * Haversine distance in kilometers between two GPS points.
 */
export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = d => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Compute compass bearing (N, NE, E, SE, S, SW, W, NW) from point A (office) to point B (complaint).
 */
export function computeCompassBearing(lat1, lon1, lat2, lon2) {
  const toRad = d => (d * Math.PI) / 180;
  const toDeg = r => (r * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  const brng = (toDeg(Math.atan2(y, x)) + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(brng / 45) % 8];
}

/**
 * Find the nearest government office using Uber H3 Hexagonal k-ring expansion (Res 7) + exact meters.
 */
export function findNearestOffice(offices, { latitude, longitude, department, shardId }) {
  if (!Array.isArray(offices) || offices.length === 0) return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

  const complaintH3Res7 = hasCoords ? latLngToCell(lat, lng, 7) : null;
  const complaintH3Res9 = hasCoords ? latLngToCell(lat, lng, 9) : null;

  const shardMatches = shardId ? offices.filter(o => o.shardId === shardId) : offices;
  const pool = shardMatches.length > 0 ? shardMatches : offices;

  const DEPT_EQUIVALENTS = {
    'Sanitation & Waste Management Dept': ['Sanitation & Waste Management Dept', 'Solid Waste Management Dept'],
    'Solid Waste Management Dept': ['Solid Waste Management Dept', 'Sanitation & Waste Management Dept']
  };
  const targetDepts = department ? (DEPT_EQUIVALENTS[department] || [department]) : [];
  const deptMatches = department
    ? pool.filter(o => o.departments.includes('All') || targetDepts.some(d => o.departments.includes(d)))
    : pool;
  let candidates = deptMatches.length > 0 ? deptMatches : pool;

  // Uber H3 Hexagonal Grid Disk (k-ring expansion at Resolution 7: k = 0, 2, 5, 10)
  if (complaintH3Res7) {
    for (const k of [0, 2, 5, 10]) {
      const hexSet = new Set(gridDisk(complaintH3Res7, k));
      const inHex = candidates.filter(o => hexSet.has(latLngToCell(o.latitude, o.longitude, 7)));
      if (inHex.length > 0) {
        candidates = inHex;
        break;
      }
    }
  }

  let best = null;
  let bestDistMeters = Infinity;
  for (const off of candidates) {
    const distMeters = hasCoords
      ? Math.round(haversineKm(lat, lng, off.latitude, off.longitude) * 1000)
      : 0;
    if (distMeters < bestDistMeters) {
      bestDistMeters = distMeters;
      const officeH3Res7 = latLngToCell(off.latitude, off.longitude, 7);
      let hexDistance = null;
      if (complaintH3Res7) {
        try {
          hexDistance = gridDistance(officeH3Res7, complaintH3Res7);
        } catch {
          hexDistance = null;
        }
      }
      best = {
        id: off.id,
        name: off.name,
        email: off.email,
        phone: off.phone,
        address: off.address,
        city: off.city,
        state: off.state,
        shardId: off.shardId,
        officeLatitude: off.latitude,
        officeLongitude: off.longitude,
        officeH3Res7,
        complaintH3Res7,
        complaintH3Res9,
        h3RingDistance: hexDistance,
        distanceMeters: distMeters,
        distanceKm: Math.round((distMeters / 1000) * 100) / 100,
        bearingFromOffice: hasCoords ? computeCompassBearing(off.latitude, off.longitude, lat, lng) : 'N',
        mapsUrl: hasCoords ? `https://www.google.com/maps?q=${lat},${lng}` : null
      };
    }
  }
  return best;
}
