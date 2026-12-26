/* p0p — IndexedDB Persistence & Settings Store */
(function () {
  window.P0P = window.P0P || {};

  const DB_NAME = 'p0p_db';
  const DB_VERSION = 1;
  const STORE_FILES = 'files';
  const STORE_REPORTS = 'reports';
  const SETTINGS_KEY = 'p0p_settings_v1';

  const DEFAULT_SETTINGS = {
    theme: 'light',
    author: '',
    geminiKey: '',
    geminiModel: 'gemini-2.5-flash',
    tags: ['عروض أسعار', 'مبيعات', 'مالية', 'عمليات', 'عملاء', 'موارد بشرية', 'مخزون', 'عام']
  };

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('المتصفح لا يدعم IndexedDB'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_FILES)) {
          const fs = db.createObjectStore(STORE_FILES, { keyPath: 'id' });
          fs.createIndex('createdAt', 'createdAt', { unique: false });
          fs.createIndex('kind', 'kind', { unique: false });
          fs.createIndex('tag', 'tag', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_REPORTS)) {
          db.createObjectStore(STORE_REPORTS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('تعذّر فتح قاعدة البيانات المحلية'));
    });
    return dbPromise;
  }

  function tx(storeName, mode, fn) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const t = db.transaction(storeName, mode);
      const store = t.objectStore(storeName);
      let req;
      try {
        req = fn(store);
      } catch (err) {
        reject(err);
        return;
      }
      if (req && typeof req.onsuccess !== 'undefined') {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } else {
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
      }
    }));
  }

  function uid() {
    return 'f_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function getSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS, tags: [...DEFAULT_SETTINGS.tags] };
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        tags: Array.isArray(parsed.tags) && parsed.tags.length ? parsed.tags : [...DEFAULT_SETTINGS.tags]
      };
    } catch {
      return { ...DEFAULT_SETTINGS, tags: [...DEFAULT_SETTINGS.tags] };
    }
  }

  function saveSettings(partial) {
    const next = { ...getSettings(), ...partial };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    return next;
  }

  async function saveFile(record) {
    const now = new Date().toISOString();
    const item = {
      id: record.id || uid(),
      name: record.name,
      ext: record.ext || '',
      kind: record.kind || 'pdf',
      mime: record.mime || 'application/octet-stream',
      size: record.size || 0,
      tag: record.tag || 'عام',
      note: record.note || '',
      reportDate: record.reportDate || now.slice(0, 10),
      source: record.source || 'upload',
      createdAt: record.createdAt || now,
      updatedAt: now,
      buffer: record.buffer || null,
      analysis: record.analysis || { status: 'pending' }
    };
    await tx(STORE_FILES, 'readwrite', (s) => s.put(item));
    return item;
  }

  async function getFile(id) {
    return tx(STORE_FILES, 'readonly', (s) => s.get(id));
  }

  async function getAllFiles(includeBuffer = false) {
    const all = await tx(STORE_FILES, 'readonly', (s) => s.getAll());
    const list = (all || []).sort((a, b) => (b.reportDate || b.createdAt).localeCompare(a.reportDate || a.createdAt));
    if (includeBuffer) return list;
    return list.map(({ buffer, ...rest }) => rest);
  }

  async function updateFileMeta(id, patch) {
    const existing = await getFile(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id, updatedAt: new Date().toISOString() };
    await tx(STORE_FILES, 'readwrite', (s) => s.put(updated));
    const { buffer, ...meta } = updated;
    return meta;
  }

  async function deleteFile(id) {
    return tx(STORE_FILES, 'readwrite', (s) => s.delete(id));
  }

  async function clearAllFiles() {
    return tx(STORE_FILES, 'readwrite', (s) => s.clear());
  }

  async function getStorageStats() {
    const files = await getAllFiles(false);
    const totalBytes = files.reduce((acc, f) => acc + (f.size || 0), 0);
    let quota = 0;
    let usage = totalBytes;
    if (navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        quota = est.quota || 0;
        if (est.usage) usage = Math.max(est.usage, totalBytes);
      } catch {}
    }
    return {
      count: files.length,
      pdfCount: files.filter((f) => f.kind === 'pdf').length,
      excelCount: files.filter((f) => f.kind === 'excel').length,
      totalBytes,
      usage,
      quota
    };
  }

  async function exportMetadataBackup() {
    const files = await getAllFiles(false);
    const settings = getSettings();
    const { geminiKey, ...safeSettings } = settings;
    return {
      app: 'p0p',
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      settings: safeSettings,
      files
    };
  }

  async function importMetadataBackup(data) {
    if (!data || data.app !== 'p0p') {
      throw new Error('ملف النسخة الاحتياطية غير صالح');
    }
    if (data.settings) {
      saveSettings({
        author: data.settings.author || '',
        tags: Array.isArray(data.settings.tags) ? data.settings.tags : DEFAULT_SETTINGS.tags,
        theme: data.settings.theme || 'light'
      });
    }
    let restored = 0;
    if (Array.isArray(data.files)) {
      for (const f of data.files) {
        if (!f || !f.id || !f.name) continue;
        const existing = await getFile(f.id);
        await saveFile({
          ...f,
          buffer: existing ? existing.buffer : null
        });
        restored++;
      }
    }
    return restored;
  }

  window.P0P.DB = {
    DEFAULT_SETTINGS,
    uid,
    getSettings,
    saveSettings,
    saveFile,
    getFile,
    getAllFiles,
    updateFileMeta,
    deleteFile,
    clearAllFiles,
    getStorageStats,
    exportMetadataBackup,
    importMetadataBackup
  };
})();
