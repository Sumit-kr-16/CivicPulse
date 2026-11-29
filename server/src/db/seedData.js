import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { DATA_DIR } from '../config/env.js';

export const LEGACY_USERS_FILE = path.join(DATA_DIR, 'users.json');
export const LEGACY_COMPLAINTS_FILE = path.join(DATA_DIR, 'complaints.json');

export const seedOrganizations = [
  {
    id: 'org_gov_default',
    name: 'CivicPulse Municipal Corporation',
    type: 'MUNICIPAL',
    shardId: 'shard_west',
    geofence: { scope: 'citywide', radiusKm: 50 },
    slaOverrides: { ackHours: 24, resolveHours: 72 },
    createdAt: new Date('2026-01-01T00:00:00Z').toISOString()
  },
  {
    id: 'org_campus_demo',
    name: 'TechPark & University Township',
    type: 'CAMPUS',
    shardId: 'shard_south',
    geofence: { scope: 'campus', lat: 12.9716, lng: 77.5946, radiusKm: 5 },
    slaOverrides: { ackHours: 4, resolveHours: 24 },
    createdAt: new Date('2026-01-02T00:00:00Z').toISOString()
  }
];

export const seedUsers = [
  {
    id: 'usr-admin-01',
    name: 'Municipal Commissioner Office',
    email: 'admin@civicpulse.gov',
    passwordHash: bcrypt.hashSync('Admin@123', 10),
    phone: '9876543210',
    role: 'admin',
    department: 'Central Municipal Administration',
    ward: 'All Wards (Metropolitan)',
    address: '',
    authProvider: 'local',
    providerId: null,
    digilockerVerified: false,
    createdAt: new Date('2026-01-01T08:00:00Z').toISOString()
  },
  {
    id: 'usr-citizen-01',
    name: 'Rajesh Kumar Sharma',
    email: 'citizen@example.com',
    passwordHash: bcrypt.hashSync('Citizen@123', 10),
    phone: '9820012345',
    role: 'citizen',
    department: null,
    ward: 'Ward 14 - Indiranagar',
    address: 'Flat 402, Green Glen Apartments, 12th Main Road',
    authProvider: 'local',
    providerId: null,
    digilockerVerified: false,
    createdAt: new Date('2026-01-10T10:00:00Z').toISOString()
  },
  {
    id: 'usr-google-01',
    name: 'Aarav Mehta',
    email: 'aarav.mehta@gmail.com',
    passwordHash: bcrypt.hashSync('Google@123', 10),
    phone: '9825011223',
    role: 'citizen',
    department: null,
    ward: 'Ward 1 - Central Market',
    address: 'Adajan Patia, Surat, Gujarat',
    authProvider: 'google',
    providerId: 'google-aarav-01',
    digilockerVerified: false,
    createdAt: new Date('2026-01-12T10:00:00Z').toISOString()
  },
  {
    id: 'usr-digilocker-01',
    name: 'Priya Deshmukh',
    email: 'dl-9820012345@digilocker.gov.in',
    passwordHash: bcrypt.hashSync('Digi@123', 10),
    phone: '9820012346',
    role: 'citizen',
    department: null,
    ward: 'Ward 11 - South Market',
    address: 'Andheri West, Mumbai, Maharashtra',
    authProvider: 'digilocker',
    providerId: 'DL-9820012345',
    digilockerVerified: true,
    createdAt: new Date('2026-01-15T10:00:00Z').toISOString()
  },
  {
    id: 'usr-worker-west-01',
    name: 'Rohan Patel (Field Engineer)',
    email: 'worker.west@civicpulse.gov',
    passwordHash: bcrypt.hashSync('Worker@123', 10),
    phone: '9825099881',
    role: 'field_worker',
    department: 'Roads & Infrastructure Dept',
    ward: 'Ward 1 - Central Market',
    address: 'Surat, Gujarat',
    authProvider: 'local',
    providerId: null,
    digilockerVerified: false,
    createdAt: new Date('2026-01-16T09:00:00Z').toISOString()
  },
  {
    id: 'usr-worker-south-01',
    name: 'Kiran Rao (Field Engineer)',
    email: 'worker.south@civicpulse.gov',
    passwordHash: bcrypt.hashSync('Worker@123', 10),
    phone: '9845099882',
    role: 'field_worker',
    department: 'Water Supply & Sewerage Board',
    ward: 'Ward 14 - Indiranagar',
    address: 'Indiranagar, Bengaluru, Karnataka',
    authProvider: 'local',
    providerId: null,
    digilockerVerified: false,
    createdAt: new Date('2026-01-16T09:05:00Z').toISOString()
  }
];

export const seedComplaints = [
  {
    id: 'CP-2026-1042',
    userId: 'usr-citizen-01',
    userName: 'Rajesh Kumar Sharma',
    userEmail: 'citizen@example.com',
    userPhone: '9820012345',
    issueId: 'rd-001',
    issueTitle: 'Pothole on Main Arterial Road',
    category: 'Roads & Footpaths',
    department: 'Roads & Infrastructure Dept',
    severity: 'High',
    description:
      'Deep circular pothole right in the center lane near metro pillar 124. Two wheelers are swerving dangerously during evening hours.',
    status: 'In Progress',
    latitude: 19.07609,
    longitude: 72.87742,
    accuracy: 3.8,
    address: 'Near Metro Pillar 124, 100 Feet Road, Indiranagar',
    ward: 'Ward 14 - Indiranagar',
    imageUrl: null,
    imageThumbUrl: null,
    geotagVerified: true,
    createdAt: new Date(Date.now() - 36 * 3600 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
    timeline: [
      {
        status: 'Submitted',
        title: 'Grievance Registered',
        comment: 'Citizen submitted grievance with verified GPS coordinates.',
        timestamp: new Date(Date.now() - 36 * 3600 * 1000).toISOString(),
        actor: 'Rajesh Kumar Sharma (Citizen)'
      },
      {
        status: 'Under Review',
        title: 'Assigned to Ward Engineer',
        comment: 'Dispatched to Junior Engineer Road Works (Ward 14) for physical inspection.',
        timestamp: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
        actor: 'Admin / Control Room'
      },
      {
        status: 'In Progress',
        title: 'Asphalt Patching Crew Dispatched',
        comment: 'Cold-mix asphalt patch team scheduled for night shift paving.',
        timestamp: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
        actor: 'Executive Engineer (Roads)'
      }
    ],
    adminNotes: 'High-density corridor. Material allocation order #AP-884 issued.',
    resolutionProof: null
  },
  {
    id: 'CP-2026-1038',
    userId: 'usr-citizen-01',
    userName: 'Rajesh Kumar Sharma',
    userEmail: 'citizen@example.com',
    userPhone: '9820012345',
    issueId: 'lt-001',
    issueTitle: 'Streetlight Not Functioning at Night',
    category: 'Street Lighting & Electrical',
    department: 'Electricity & Public Lighting Dept',
    severity: 'Medium',
    description: 'Pole #L-42 light repaired and restored with new LED driver.',
    status: 'Resolved',
    latitude: 19.08215,
    longitude: 72.88451,
    accuracy: 4.2,
    address: 'Opposite Community Park Gate 2, 7th Cross',
    ward: 'Ward 14 - Indiranagar',
    imageUrl: null,
    imageThumbUrl: null,
    geotagVerified: true,
    createdAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 14 * 3600 * 1000).toISOString(),
    timeline: [
      {
        status: 'Submitted',
        title: 'Grievance Registered',
        comment: 'Geotagged complaint logged by citizen.',
        timestamp: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
        actor: 'Rajesh Kumar Sharma (Citizen)'
      },
      {
        status: 'In Progress',
        title: 'Lineman Inspection',
        comment: 'Cable continuity verified and faulty ballast replaced.',
        timestamp: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
        actor: 'Assistant Lineman (BESCOM)'
      },
      {
        status: 'Resolved',
        title: 'Streetlight Operational',
        comment: 'Luminaire tested and light intensity verified at 65 lux.',
        timestamp: new Date(Date.now() - 14 * 3600 * 1000).toISOString(),
        actor: 'Junior Engineer (Lighting)'
      }
    ],
    adminNotes: 'LED driver replaced under AMC warranty.',
    resolutionProof: null
  },
  {
    id: 'CP-2026-1015',
    userId: 'usr-citizen-01',
    userName: 'Rajesh Kumar Sharma',
    userEmail: 'citizen@example.com',
    userPhone: '9820012345',
    issueId: 'wt-001',
    issueTitle: 'Underground Sewer Line Overflowing on Street',
    category: 'Water Supply & Sewerage',
    department: 'Water Supply & Sewerage Board',
    severity: 'Critical',
    description: 'Sewage manhole backed up overflowing into pedestrian walkway near vegetable market.',
    status: 'Resolved',
    latitude: 19.07123,
    longitude: 72.87118,
    accuracy: 2.9,
    address: 'Old Market Road, Corner of Fruit Market',
    ward: 'Ward 11 - South Market',
    imageUrl: null,
    imageThumbUrl: null,
    geotagVerified: true,
    createdAt: new Date(Date.now() - 96 * 3600 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
    timeline: [
      {
        status: 'Submitted',
        title: 'Grievance Registered',
        comment: 'Critical sanitary overflow reported with GPS timestamp.',
        timestamp: new Date(Date.now() - 96 * 3600 * 1000).toISOString(),
        actor: 'Rajesh Kumar Sharma (Citizen)'
      },
      {
        status: 'In Progress',
        title: 'Super-Sucker Suction Jetting Deployed',
        comment: 'Emergency jetting truck de-silted 180m stormwater/sewer culvert.',
        timestamp: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
        actor: 'Asst Engineer BWSSB'
      },
      {
        status: 'Resolved',
        title: 'Culvert Unblocked & Disinfected',
        comment: 'Blockage cleared, new heavy-duty precast RCC lid seated and area sanitized.',
        timestamp: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
        actor: 'Ward Inspector'
      }
    ],
    adminNotes: 'Super-sucker unit vehicle #KA-03-GA-4412 utilized. Debris removed: 1.4 tonnes.',
    resolutionProof: {
      resolvedImageUrl: null,
      resolvedAt: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
      resolvedLatitude: 19.07125,
      resolvedLongitude: 72.8712,
      adminEmail: 'admin@civicpulse.gov',
      notes: 'Cleared complete conduit line, high-pressure jetting performed and sealed with leakproof composite slab.'
    }
  }
];

export function loadLegacyUsers() {
  if (fs.existsSync(LEGACY_USERS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(LEGACY_USERS_FILE, 'utf-8'));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {}
  }
  return seedUsers;
}

export function loadLegacyComplaints() {
  if (fs.existsSync(LEGACY_COMPLAINTS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(LEGACY_COMPLAINTS_FILE, 'utf-8'));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {}
  }
  return seedComplaints;
}
