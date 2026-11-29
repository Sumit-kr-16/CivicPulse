import civicIssuesData from '../../../server/data/civicIssues.json';

export const CIVIC_ISSUES = civicIssuesData;

export const CIVIC_CATEGORIES = [
  'All',
  'Roads & Footpaths',
  'Street Lighting & Electrical',
  'Water Supply & Sewerage',
  'Solid Waste & Sanitation',
  'Traffic & Road Safety',
  'Public Health & Environment',
  'Parks, Gardens & Trees',
  'Stray Animal Control',
  'Encroachments & Illegal Structures',
  'Public Amenities & Transport',
  'Water Bodies & Conservation'
];

export const CITY_WARDS = [
  'All Wards',
  'Ward 1 - Central Market',
  'Ward 2 - Railway Colony',
  'Ward 3 - Civil Lines',
  'Ward 4 - Green Park',
  'Ward 5 - Industrial Area',
  'Ward 6 - University North',
  'Ward 7 - Lakeview East',
  'Ward 8 - Gandhi Nagar',
  'Ward 9 - Subhash Nagar',
  'Ward 10 - IT Corridor',
  'Ward 11 - South Market',
  'Ward 12 - Airport Road',
  'Ward 13 - Old Heritage City',
  'Ward 14 - Indiranagar',
  'Ward 15 - Metro Terminal'
];

export function getSeverityBadge(severity) {
  switch (severity?.toLowerCase()) {
    case 'critical':
      return {
        bg: 'bg-red-100 text-red-700 border-red-300',
        dot: 'bg-red-500',
        label: 'Critical'
      };
    case 'high':
      return {
        bg: 'bg-amber-100 text-amber-700 border-amber-300',
        dot: 'bg-amber-500',
        label: 'High'
      };
    case 'medium':
      return {
        bg: 'bg-blue-100 text-blue-700 border-blue-300',
        dot: 'bg-blue-500',
        label: 'Medium'
      };
    case 'low':
    default:
      return {
        bg: 'bg-emerald-100 text-emerald-700 border-emerald-300',
        dot: 'bg-emerald-500',
        label: 'Low'
      };
  }
}

export function getStatusBadge(status) {
  switch (status?.toLowerCase()) {
    case 'resolved':
      return {
        bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dot: 'bg-emerald-500',
        label: 'Resolved'
      };
    case 'pending verification':
      return {
        bg: 'bg-teal-50 text-teal-700 border-teal-300',
        dot: 'bg-teal-500',
        label: 'Pending Verification'
      };
    case 'reopened':
      return {
        bg: 'bg-rose-50 text-rose-700 border-rose-300',
        dot: 'bg-rose-500',
        label: 'Reopened'
      };
    case 'escalated':
      return {
        bg: 'bg-orange-50 text-orange-700 border-orange-300',
        dot: 'bg-orange-500',
        label: 'Escalated'
      };
    case 'assigned':
      return {
        bg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        dot: 'bg-indigo-500',
        label: 'Assigned'
      };
    case 'in progress':
      return {
        bg: 'bg-blue-50 text-blue-700 border-blue-200',
        dot: 'bg-blue-500',
        label: 'In Progress'
      };
    case 'under review':
      return {
        bg: 'bg-purple-50 text-purple-700 border-purple-200',
        dot: 'bg-purple-500',
        label: 'Under Review'
      };
    case 'rejected':
      return {
        bg: 'bg-slate-100 text-slate-700 border-slate-300',
        dot: 'bg-slate-500',
        label: 'Rejected'
      };
    case 'pending':
    default:
      return {
        bg: 'bg-amber-50 text-amber-700 border-amber-200',
        dot: 'bg-amber-500',
        label: 'Pending'
      };
  }
}
