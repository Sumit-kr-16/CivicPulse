import fs from 'fs';
import path from 'path';
import { DATA_DIR } from '../config/env.js';

const ISSUES_PATH = path.join(DATA_DIR, 'civicIssues.json');

export const DEPARTMENT_ALIASES = {
  'Solid Waste Management Dept': 'Sanitation & Waste Management Dept'
};

let cachedCatalogue = null;

/**
 * Load the canonical 111-issue catalogue from server/data/civicIssues.json.
 */
export function getCanonicalIssues() {
  if (!cachedCatalogue) {
    const raw = fs.readFileSync(ISSUES_PATH, 'utf-8');
    cachedCatalogue = JSON.parse(raw);
  }
  return cachedCatalogue;
}

export function getCanonicalCategories() {
  return Array.from(new Set(getCanonicalIssues().map(item => item.category)));
}

export function getCanonicalDepartments() {
  return Array.from(new Set(getCanonicalIssues().map(item => item.department)));
}

/**
 * Normalize legacy/aliased department names to the canonical catalogue department.
 */
export function normalizeDepartmentName(department = '') {
  const clean = String(department || '').trim();
  if (!clean) return '';
  return DEPARTMENT_ALIASES[clean] || clean;
}

/**
 * Resolve a reported issue against the canonical civicIssues.json catalogue.
 * Never invents missing issue IDs or categories.
 */
export function resolveCanonicalIssue({ issueId = '', issueTitle = '', category = '' } = {}) {
  const issues = getCanonicalIssues();
  const cleanId = String(issueId || '').trim();
  const cleanTitle = String(issueTitle || '').trim();
  const cleanCategory = String(category || '').trim();

  if (cleanId) {
    const byId = issues.find(x => x.id === cleanId);
    if (byId) {
      return {
        matched: true,
        validIssueId: true,
        issue: byId,
        canonicalIssueId: byId.id,
        canonicalTitle: byId.title,
        canonicalCategory: byId.category,
        canonicalDepartment: byId.department,
        issueIdError: null
      };
    }
  }

  if (cleanTitle) {
    const lowerTitle = cleanTitle.toLowerCase();
    const byExactTitle = issues.find(x => x.title.toLowerCase() === lowerTitle);
    if (byExactTitle) {
      return {
        matched: true,
        validIssueId: !cleanId,
        issue: byExactTitle,
        canonicalIssueId: byExactTitle.id,
        canonicalTitle: byExactTitle.title,
        canonicalCategory: byExactTitle.category,
        canonicalDepartment: byExactTitle.department,
        issueIdError: cleanId ? `Unknown issueId "${cleanId}"` : null
      };
    }

    // Soft keyword match only for WhatsApp free-text or partial titles
    const tokens = lowerTitle.split(/[^a-z0-9]+/).filter(t => t.length >= 4);
    if (tokens.length > 0) {
      let best = null;
      let bestScore = 0;
      for (const item of issues) {
        const itemText = `${item.title} ${item.category}`.toLowerCase();
        const score = tokens.reduce((acc, tok) => acc + (itemText.includes(tok) ? 1 : 0), 0);
        if (score > bestScore && (!cleanCategory || item.category.toLowerCase() === cleanCategory.toLowerCase())) {
          best = item;
          bestScore = score;
        }
      }
      if (best && bestScore >= 2) {
        return {
          matched: true,
          validIssueId: false,
          issue: best,
          canonicalIssueId: best.id,
          canonicalTitle: best.title,
          canonicalCategory: best.category,
          canonicalDepartment: best.department,
          issueIdError: cleanId ? `Unknown issueId "${cleanId}"` : null
        };
      }
    }
  }

  const validCategory = cleanCategory
    ? getCanonicalCategories().find(c => c.toLowerCase() === cleanCategory.toLowerCase()) || null
    : null;

  return {
    matched: false,
    validIssueId: false,
    issue: null,
    canonicalIssueId: null,
    canonicalTitle: cleanTitle || null,
    canonicalCategory: validCategory,
    canonicalDepartment: validCategory
      ? issues.find(x => x.category === validCategory)?.department || null
      : null,
    issueIdError: cleanId ? `Unknown or non-canonical issueId "${cleanId}"` : null
  };
}

/**
 * Look up the canonical department for a given category from civicIssues.json.
 */
export function getDepartmentForCategory(category = '') {
  const clean = String(category || '').trim().toLowerCase();
  if (!clean) return null;
  const match = getCanonicalIssues().find(x => x.category.toLowerCase() === clean);
  return match ? match.department : null;
}
