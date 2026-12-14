/* Dustbiner - tiny translation engine shared by the main process and the UI.
   UMD module: works with require() in Node/Electron and as a classic <script> in the renderer.

   Dictionaries live in ./locales/<code>.js. A value is either a string or a plural object
   ({ one, few, many, other }) chosen with Intl.PluralRules from the numeric `n` variable.
   Placeholders look like {name}; numbers passed as variables are formatted for the current locale. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.I18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // English is the default language and the fallback for any missing key.
  const LANGS = [
    { code: 'en', name: 'English', locale: 'en-US' },
    { code: 'it', name: 'Italiano', locale: 'it-IT' },
    { code: 'es', name: 'Español', locale: 'es-ES' },
    { code: 'fr', name: 'Français', locale: 'fr-FR' },
    { code: 'de', name: 'Deutsch', locale: 'de-DE' },
    { code: 'pt', name: 'Português', locale: 'pt-BR' },
    { code: 'zh', name: '简体中文', locale: 'zh-CN' }
  ];
  const DEFAULT = 'en';
  const BY_CODE = {};
  for (const l of LANGS) BY_CODE[l.code] = l;

  const dicts = {};
  const listeners = new Set();
  let lang = DEFAULT;
  let plural = null;
  let intFmt = null;

  function register(code, dict) { dicts[code] = Object.assign(dicts[code] || {}, dict); }
  function has(code) { return Object.prototype.hasOwnProperty.call(BY_CODE, code); }
  function getLang() { return lang; }
  function locale() { return BY_CODE[lang].locale; }

  function setLang(code) {
    const next = has(code) ? code : DEFAULT;
    const changed = next !== lang;
    lang = next;
    plural = null;
    intFmt = null;
    if (changed) for (const cb of listeners) { try { cb(lang); } catch (e) { /* a listener must not break the others */ } }
    return lang;
  }

  function onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); }

  // Raw dictionary value (string, plural object or array), falling back to English.
  function raw(key) {
    const d = dicts[lang];
    if (d && d[key] != null) return d[key];
    const en = dicts[DEFAULT];
    return en ? en[key] : undefined;
  }

  function show(v) {
    if (typeof v === 'number') {
      if (!intFmt) intFmt = new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 });
      return intFmt.format(v);
    }
    return v == null ? '' : String(v);
  }

  function t(key, vars) {
    let v = raw(key);
    if (v == null) return key;
    if (typeof v === 'object' && !Array.isArray(v)) {
      const n = vars && typeof vars.n === 'number' ? vars.n : 0;
      if (!plural) plural = new Intl.PluralRules(locale());
      const form = plural.select(n);
      v = v[form] != null ? v[form] : v.other;
    }
    v = String(v);
    if (!vars) return v;
    return v.replace(/\{(\w+)\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? show(vars[k]) : m));
  }

  const api = { LANGS, DEFAULT, register, has, getLang, setLang, locale, onChange, raw, t };

  // In Node/Electron every dictionary is loaded right away; in the browser each
  // locales/<code>.js script registers itself after this file.
  if (typeof module === 'object' && module.exports) {
    for (const l of LANGS) register(l.code, require('./locales/' + l.code + '.js'));
  }
  return api;
});
