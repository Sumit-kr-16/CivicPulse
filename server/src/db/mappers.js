import { resolveShard } from '../../sharding.js';

export const toIso = v => (v instanceof Date ? v.toISOString() : v);

export function mapUserRow(row, includeHash = true) {
  if (!row) return null;
  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || '',
    ward: row.ward || 'Central Municipal Zone',
    address: row.address || '',
    role: row.role || 'citizen',
    department: row.department || null,
    authProvider: row.auth_provider || 'local',
    providerId: row.provider_id || null,
    digilockerVerified: Boolean(row.digilocker_verified),
    organizationId: row.organization_id || 'org_gov_default',
    dpdpConsentAt: toIso(row.dpdp_consent_at) || null,
    deletedAt: toIso(row.deleted_at) || null,
    createdAt: toIso(row.created_at)
  };
  if (includeHash) {
    user.passwordHash = row.password_hash || null;
  }
  return user;
}

export function mapComplaintRow(row, timeline = []) {
  if (!row) return null;
  const hasResolution =
    row.resolution_at || row.resolution_image_url || row.resolution_notes || row.resolution_admin_email;

  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    userPhone: row.user_phone || '',
    issueId: row.issue_id,
    issueTitle: row.issue_title,
    category: row.category,
    department: row.department,
    severity: row.severity || 'Medium',
    description: row.description || '',
    status: row.status,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    accuracy: Number(row.accuracy ?? 5),
    address: row.address,
    ward: row.ward,
    imageUrl: row.image_url || null,
    imageThumbUrl: row.image_thumb_url || null,
    geotagVerified: Boolean(row.geotag_verified),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    timeline: timeline.map(t => ({
      status: t.status,
      title: t.title,
      comment: t.comment || '',
      timestamp: toIso(t.timestamp),
      actor: t.actor
    })),
    adminNotes: row.admin_notes || '',
    aiMetadata: row.ai_metadata
      ? typeof row.ai_metadata === 'string'
        ? JSON.parse(row.ai_metadata)
        : row.ai_metadata
      : null,
    supporterCount: Number(row.supporter_count) || 1,
    assignedWorkerId: row.assigned_worker_id || null,
    assignedWorkerName: row.assigned_worker_name || null,
    assignedAt: toIso(row.assigned_at) || null,
    verificationDueAt: toIso(row.verification_due_at) || null,
    slaDueAt: toIso(row.sla_due_at) || null,
    escalationLevel: Number(row.escalation_level) || 0,
    reopenReason: row.reopen_reason || '',
    organizationId: row.organization_id || 'org_gov_default',
    shardId: row.shard_id || resolveShard({ latitude: row.latitude, longitude: row.longitude, address: row.address }),
    state: row.state || '',
    city: row.city || '',
    routedOffice: row.routed_office
      ? typeof row.routed_office === 'string'
        ? JSON.parse(row.routed_office)
        : row.routed_office
      : null,
    resolutionProof: hasResolution
      ? {
          resolvedImageUrl: row.resolution_image_url || null,
          resolvedAt: toIso(row.resolution_at || row.updated_at),
          resolvedLatitude: row.resolution_latitude != null ? Number(row.resolution_latitude) : Number(row.latitude),
          resolvedLongitude: row.resolution_longitude != null ? Number(row.resolution_longitude) : Number(row.longitude),
          resolutionDistanceMeters: row.resolution_distance_meters != null ? Number(row.resolution_distance_meters) : null,
          adminEmail: row.resolution_admin_email || 'admin@civicpulse.gov',
          notes: row.resolution_notes || ''
        }
      : null
  };
}

export function mapNotificationRow(r) {
  return {
    id: r.id,
    complaintId: r.complaint_id,
    organizationId: r.organization_id || 'org_gov_default',
    shardId: r.shard_id,
    officeId: r.office_id,
    officeName: r.office_name,
    officeEmail: r.office_email,
    city: r.city,
    state: r.state,
    ward: r.ward,
    issueTitle: r.issue_title,
    category: r.category,
    severity: r.severity,
    distanceMeters: Number(r.distance_meters) || 0,
    bearing: r.bearing,
    channel: r.channel,
    isRead: Boolean(r.is_read),
    createdAt: toIso(r.created_at)
  };
}

export function mapUserNotificationRow(r) {
  return {
    id: r.id,
    userId: r.user_id,
    complaintId: r.complaint_id,
    title: r.title,
    message: r.message,
    type: r.type || 'info',
    isRead: Boolean(r.is_read),
    createdAt: toIso(r.created_at)
  };
}

export function mapOrganizationRow(r) {
  if (!r) return null;
  const parseJson = v => (typeof v === 'string' ? JSON.parse(v) : v);
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    shardId: r.shard_id,
    geofence: r.geofence_json ? parseJson(r.geofence_json) : null,
    slaOverrides: r.sla_overrides_json ? parseJson(r.sla_overrides_json) : null,
    createdAt: toIso(r.created_at)
  };
}

export function computeStats(complaints) {
  const total = complaints.length;
  const pending = complaints.filter(c => c.status === 'Pending').length;
  const inProgress = complaints.filter(c => c.status === 'In Progress').length;
  const resolved = complaints.filter(c => c.status === 'Resolved').length;
  const rejected = complaints.filter(c => c.status === 'Rejected').length;

  const byCategory = {};
  const byDepartment = {};
  const byWard = {};

  complaints.forEach(c => {
    byCategory[c.category] = (byCategory[c.category] || 0) + 1;
    byDepartment[c.department] = (byDepartment[c.department] || 0) + 1;
    byWard[c.ward] = (byWard[c.ward] || 0) + 1;
  });

  return {
    total,
    pending,
    inProgress,
    resolved,
    rejected,
    resolutionRate: total > 0 ? Math.round((resolved / total) * 100) : 0,
    byCategory,
    byDepartment,
    byWard
  };
}
