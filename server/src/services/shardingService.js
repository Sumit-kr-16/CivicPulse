import fs from 'fs';
import path from 'path';
import { DATA_DIR } from '../config/env.js';
export { REGIONAL_SHARDS, REGION_PRESETS, resolveShard, pickShardNode, findNearestOffice, haversineKm } from '../../sharding.js';

export function loadGovernmentOffices() {
  try {
    const p = path.join(DATA_DIR, 'governmentOffices.json');
    return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch {
    return [];
  }
}
