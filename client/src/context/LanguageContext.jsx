import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { Globe } from 'lucide-react';

export const INDIAN_LANGUAGES = [
  { code: 'en', speechCode: 'en-IN', label: 'English' },
  { code: 'hi', speechCode: 'hi-IN', label: 'हिन्दी (Hindi)' },
  { code: 'bn', speechCode: 'bn-IN', label: 'বাংলা (Bengali)' },
  { code: 'te', speechCode: 'te-IN', label: 'తెలుగు (Telugu)' },
  { code: 'mr', speechCode: 'mr-IN', label: 'मराठी (Marathi)' },
  { code: 'ta', speechCode: 'ta-IN', label: 'தமிழ் (Tamil)' },
  { code: 'gu', speechCode: 'gu-IN', label: 'ગુજરાતી (Gujarati)' },
  { code: 'kn', speechCode: 'kn-IN', label: 'ಕನ್ನಡ (Kannada)' },
  { code: 'ml', speechCode: 'ml-IN', label: 'മലയാളം (Malayalam)' },
  { code: 'pa', speechCode: 'pa-IN', label: 'ਪੰਜਾਬੀ (Punjabi)' },
  { code: 'ur', speechCode: 'ur-IN', label: 'اردو (Urdu)' },
  { code: 'or', speechCode: 'or-IN', label: 'ଓଡ଼ିଆ (Odia)' },
  { code: 'as', speechCode: 'as-IN', label: 'অসমীয়া (Assamese)' }
];

const LanguageContext = createContext(null);

const STORAGE_LANG_KEY = 'civicpulse_lang';
const CACHE_PREFIX = 'civicpulse_i18n_v1_';
const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];

const textOriginals = new WeakMap();
const attrOriginals = new WeakMap();

function shouldSkipElement(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = el.tagName;
  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'CODE' || tag === 'PRE' || tag === 'TEXTAREA') {
    return true;
  }
  if (el.closest('[data-no-translate="true"], [data-lang-switcher="true"], .font-mono, .leaflet-container')) {
    return true;
  }
  return false;
}

function isTranslatableText(str) {
  const trimmed = String(str || '').trim();
  if (!trimmed || trimmed.length < 2) return false;
  if (/^[\d\s.,:%+\-•/|()[\]#@₹$]+$/.test(trimmed)) return false;
  if (/^https?:\/\//i.test(trimmed)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;
  if (/^CP-\d{4}-\d+$/i.test(trimmed)) return false;
  return true;
}

function loadLangCache(lang) {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${lang}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLangCache(lang, cacheObj) {
  try {
    const entries = Object.entries(cacheObj);
    const trimmed = entries.length > 1200 ? Object.fromEntries(entries.slice(-1000)) : cacheObj;
    localStorage.setItem(`${CACHE_PREFIX}${lang}`, JSON.stringify(trimmed));
  } catch {}
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LANG_KEY);
      return INDIAN_LANGUAGES.some(l => l.code === saved) ? saved : 'en';
    } catch {
      return 'en';
    }
  });
  const [translating, setTranslating] = useState(false);

  const isMutatingDomRef = useRef(false);
  const timerRef = useRef(null);
  const activeLangRef = useRef(language);
  activeLangRef.current = language;

  const setLanguage = useCallback(code => {
    const valid = INDIAN_LANGUAGES.some(l => l.code === code) ? code : 'en';
    setLanguageState(valid);
    try {
      localStorage.setItem(STORAGE_LANG_KEY, valid);
    } catch {}
    document.documentElement.lang = valid;
  }, []);

  const applyDomTranslation = useCallback(async targetLang => {
    const root = document.getElementById('root');
    if (!root) return;

    const textTargets = [];
    const attrTargets = [];

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || shouldSkipElement(parent)) continue;
      if (!textOriginals.has(node)) {
        textOriginals.set(node, node.nodeValue);
      }
      const orig = textOriginals.get(node);
      if (isTranslatableText(orig)) {
        textTargets.push({ node, orig });
      }
    }

    const elements = root.querySelectorAll('[placeholder], [title], [aria-label], [alt]');
    elements.forEach(el => {
      if (shouldSkipElement(el)) return;
      let map = attrOriginals.get(el);
      if (!map) {
        map = {};
        attrOriginals.set(el, map);
      }
      for (const attr of TRANSLATABLE_ATTRS) {
        if (el.hasAttribute(attr)) {
          if (!(attr in map)) {
            map[attr] = el.getAttribute(attr);
          }
          const orig = map[attr];
          if (isTranslatableText(orig)) {
            attrTargets.push({ el, attr, orig });
          }
        }
      }
    });

    if (targetLang === 'en') {
      isMutatingDomRef.current = true;
      try {
        for (const { node: n, orig } of textTargets) {
          if (n.nodeValue !== orig) n.nodeValue = orig;
        }
        for (const { el, attr, orig } of attrTargets) {
          if (el.getAttribute(attr) !== orig) el.setAttribute(attr, orig);
        }
      } finally {
        isMutatingDomRef.current = false;
      }
      setTranslating(false);
      return;
    }

    const cache = loadLangCache(targetLang);
    const uniqueMissing = new Set();

    for (const { orig } of textTargets) {
      const key = orig.trim();
      if (!cache[key]) uniqueMissing.add(key);
    }
    for (const { orig } of attrTargets) {
      const key = orig.trim();
      if (!cache[key]) uniqueMissing.add(key);
    }

    const applyFromCache = () => {
      if (activeLangRef.current !== targetLang) return;
      isMutatingDomRef.current = true;
      try {
        for (const { node: n, orig } of textTargets) {
          const key = orig.trim();
          const translated = cache[key];
          if (translated) {
            const leading = orig.match(/^\s*/)?.[0] || '';
            const trailing = orig.match(/\s*$/)?.[0] || '';
            const nextVal = `${leading}${translated}${trailing}`;
            if (n.nodeValue !== nextVal) n.nodeValue = nextVal;
          }
        }
        for (const { el, attr, orig } of attrTargets) {
          const translated = cache[orig.trim()];
          if (translated && el.getAttribute(attr) !== translated) {
            el.setAttribute(attr, translated);
          }
        }
      } finally {
        isMutatingDomRef.current = false;
      }
    };

    applyFromCache();

    if (uniqueMissing.size === 0) {
      setTranslating(false);
      return;
    }

    setTranslating(true);
    const langObj = INDIAN_LANGUAGES.find(l => l.code === targetLang);
    const missingArr = Array.from(uniqueMissing);

    try {
      for (let i = 0; i < missingArr.length; i += 60) {
        if (activeLangRef.current !== targetLang) break;
        const chunk = missingArr.slice(i, i + 60);
        const res = await fetch('/api/public/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            texts: chunk,
            targetLang,
            targetLangName: langObj?.label || targetLang
          })
        });
        if (res.ok) {
          const data = await res.json();
          Object.assign(cache, data.translations || {});
        }
      }
      saveLangCache(targetLang, cache);
      applyFromCache();
    } catch {
      // Fail gracefully keeping existing text
    } finally {
      if (activeLangRef.current === targetLang) {
        setTranslating(false);
      }
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    applyDomTranslation(language);

    const root = document.getElementById('root');
    if (!root) return;

    const observer = new MutationObserver(() => {
      if (isMutatingDomRef.current || activeLangRef.current === 'en') return;
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        applyDomTranslation(activeLangRef.current);
      }, 160);
    });

    observer.observe(root, { childList: true, subtree: true });
    return () => {
      clearTimeout(timerRef.current);
      observer.disconnect();
    };
  }, [language, applyDomTranslation]);

  const currentLanguage = INDIAN_LANGUAGES.find(l => l.code === language) || INDIAN_LANGUAGES[0];

  return (
    <LanguageContext.Provider value={{ language, setLanguage, currentLanguage, translating }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext) || {
    language: 'en',
    setLanguage: () => {},
    currentLanguage: INDIAN_LANGUAGES[0],
    translating: false
  };
}

export function LanguageSelector({ variant = 'header' }) {
  const { language, setLanguage, translating } = useLanguage();
  const isDarkHeader = variant === 'header';

  return (
    <div
      data-lang-switcher="true"
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors ${
        isDarkHeader
          ? 'bg-white/10 hover:bg-white/15 border-white/20 text-white'
          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
      }`}
      title="Select Website Language"
    >
      <Globe className={`w-3.5 h-3.5 flex-shrink-0 ${translating ? 'animate-spin' : ''}`} />
      <select
        data-lang-switcher="true"
        aria-label="Select Website Language"
        value={language}
        onChange={e => setLanguage(e.target.value)}
        className={`bg-transparent text-xs font-semibold focus:outline-none cursor-pointer max-w-[115px] sm:max-w-none ${
          isDarkHeader ? 'text-white [&>option]:text-slate-900' : 'text-slate-800 dark:text-slate-100 [&>option]:text-slate-900'
        }`}
      >
        {INDIAN_LANGUAGES.map(lang => (
          <option key={lang.code} value={lang.code}>
            {lang.label}
          </option>
        ))}
      </select>
    </div>
  );
}
