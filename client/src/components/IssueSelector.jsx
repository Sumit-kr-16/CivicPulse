import React, { useState, useMemo, useRef, useEffect } from 'react';
import { CIVIC_ISSUES, CIVIC_CATEGORIES, getSeverityBadge } from '../data/civicIssues';
import { Search, ChevronDown, Check, AlertCircle, Clock, ShieldCheck, X } from 'lucide-react';

export default function IssueSelector({ selectedIssue, onSelectIssue }) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const dropdownRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Filter issues
  const filteredIssues = useMemo(() => {
    return CIVIC_ISSUES.filter(issue => {
      const matchCat = activeCategory === 'All' || issue.category === activeCategory;
      const matchSearch =
        searchTerm === '' ||
        issue.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        issue.department.toLowerCase().includes(searchTerm.toLowerCase()) ||
        issue.category.toLowerCase().includes(searchTerm.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [activeCategory, searchTerm]);

  // Group by category for cleaner display
  const groupedIssues = useMemo(() => {
    const groups = {};
    filteredIssues.forEach(issue => {
      if (!groups[issue.category]) groups[issue.category] = [];
      groups[issue.category].push(issue);
    });
    return groups;
  }, [filteredIssues]);

  return (
    <div className="relative w-full" ref={dropdownRef}>
      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
        Select Civic Issue <span className="text-red-500">*</span>
        <span className="ml-2 text-xs font-normal normal-case text-slate-500 dark:text-slate-400">
          ({CIVIC_ISSUES.length}+ catalogued issues across 12 departments)
        </span>
      </label>

      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-left transition-all ${
          isOpen
            ? 'border-sky-500 ring-2 ring-sky-100 dark:ring-sky-900 bg-white dark:bg-slate-900'
            : selectedIssue
            ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400'
            : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-900 text-slate-500'
        }`}
      >
        {selectedIssue ? (
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <span
              className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                getSeverityBadge(selectedIssue.severity).dot
              }`}
            />
            <div className="truncate">
              <span className="text-sm font-semibold text-slate-900 dark:text-white block truncate">
                {selectedIssue.title}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate block">
                {selectedIssue.department} • SLA: {selectedIssue.slaHours}h
              </span>
            </div>
          </div>
        ) : (
          <span className="text-sm text-slate-400 dark:text-slate-500">
            Click to search & select from 150+ civic issues (potholes, streetlights, drainage...)
          </span>
        )}
        <ChevronDown
          className={`w-4 h-4 text-slate-400 transition-transform flex-shrink-0 ${
            isOpen ? 'rotate-180 text-sky-600' : ''
          }`}
        />
      </button>

      {/* Selected Item Summary Card */}
      {selectedIssue && !isOpen && (
        <div className="mt-2 p-2.5 bg-sky-50/70 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900 rounded-lg flex items-center justify-between text-xs text-sky-900 dark:text-sky-300">
          <div className="flex items-center gap-3">
            <span className="font-medium text-slate-700 dark:text-slate-300">Category: {selectedIssue.category}</span>
            <span className="text-slate-300 dark:text-slate-600">•</span>
            <span className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
              <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" /> SLA Target: {selectedIssue.slaHours} Hours
            </span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
              getSeverityBadge(selectedIssue.severity).bg
            }`}
          >
            {selectedIssue.severity} Priority
          </span>
        </div>
      )}

      {/* Dropdown Menu Modal */}
      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-2 bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden max-h-[480px] flex flex-col">
          {/* Header Search & Category Filter */}
          <div className="p-3 border-b border-slate-100 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/60 space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search issues (e.g. pothole, streetlight, wire, water, garbage...)"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                autoFocus
                className="w-full pl-9 pr-8 py-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-900 placeholder:text-slate-400"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
              {CIVIC_CATEGORIES.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-colors ${
                    activeCategory === cat
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Issues List Container */}
          <div className="overflow-y-auto p-2 divide-y divide-slate-100 dark:divide-slate-700 flex-1">
            {Object.keys(groupedIssues).length === 0 ? (
              <div className="py-10 text-center text-slate-500 dark:text-slate-400">
                <AlertCircle className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                <p className="text-sm font-medium">No matching civic issues found</p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Try searching with a different keyword</p>
              </div>
            ) : (
              Object.entries(groupedIssues).map(([catName, items]) => (
                <div key={catName} className="py-2 first:pt-0 last:pb-0">
                  <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center justify-between">
                    <span>{catName}</span>
                    <span className="text-[10px] font-normal text-slate-400 dark:text-slate-500">({items.length})</span>
                  </div>
                  <div className="space-y-1 mt-1">
                    {items.map(issue => {
                      const isSelected = selectedIssue?.id === issue.id;
                      const badge = getSeverityBadge(issue.severity);
                      return (
                        <button
                          key={issue.id}
                          type="button"
                          onClick={() => {
                            onSelectIssue(issue);
                            setIsOpen(false);
                          }}
                          className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left transition-colors ${
                            isSelected
                              ? 'bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-700/60 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 pr-2">
                            <span
                              className={`w-2 h-2 rounded-full flex-shrink-0 ${badge.dot}`}
                            />
                            <div className="truncate">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {issue.title}
                              </p>
                              <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                {issue.department} • SLA: {issue.slaHours}h
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badge.bg}`}
                            >
                              {issue.severity}
                            </span>
                            {isSelected && (
                              <Check className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
