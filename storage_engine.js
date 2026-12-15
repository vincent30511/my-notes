/**
 * VIN NOTE v3.8.0 高效分片儲存與筆記整理引擎 (VINStorageEngine)
 *
 * 設計最高原則（零遺失鐵律）：
 * 1. 所有既有 Google Drive 路徑、localStorage 鍵值與 IndexedDB 資料庫皆保持相容。
 * 2. 新增獨立 L2 分片儲存庫 `LVI_Note_FastStore_IDB`，將龐大筆記內文、大型草稿與工作區熱快取從同步 localStorage 卸載，避免主執行緒卡頓。
 * 3. 絕對不刪除 `synced === false` 草稿與 `lvi_emergency_draft_*` 緊急備份。
 */
(function (global) {
  'use strict';

  const FAST_IDB_NAME = 'LVI_Note_FastStore_IDB';
  const FAST_IDB_VERSION = 1;
  const STORE_NOTE_CONTENTS = 'note_contents';
  const STORE_NOTE_DRAFTS = 'note_drafts';
  const STORE_WORKSPACE_BLOBS = 'workspace_blobs';

  let fastDbPromise = null;
  let historyDbPromise = null;
  let historyDbKey = '';

  let cachedTurndown = null;
  let cachedTurndownKey = '';

  let lastWorkspaceHash = '';
  let lastNotesMetaHash = '';

  let pendingHistoryTimer = null;
  let pendingHistoryIdleId = null;
  let pendingHistoryRunner = null;
  let historyFlushBound = false;

  let pendingNoteWrites = new Map();
  let pendingNoteWriteTimer = null;

  /**
   * 計算 FNV-1a 32-bit 字串指紋，用於無成本髒資料比對，跳過重複序列化與寫入。
   */
  function fnv1aHash(str) {
    if (!str) return '0';
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36) + '_' + str.length;
  }

  /**
   * 開啟 L2 分片 FastStore IndexedDB（單例連線快取）。
   */
  function openFastStoreDB() {
    if (fastDbPromise) return fastDbPromise;
    if (typeof indexedDB === 'undefined') {
      return Promise.resolve(null);
    }
    fastDbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(FAST_IDB_NAME, FAST_IDB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NOTE_CONTENTS)) {
            db.createObjectStore(STORE_NOTE_CONTENTS, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_NOTE_DRAFTS)) {
            db.createObjectStore(STORE_NOTE_DRAFTS, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(STORE_WORKSPACE_BLOBS)) {
            db.createObjectStore(STORE_WORKSPACE_BLOBS, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            try { db.close(); } catch (_) {}
            fastDbPromise = null;
          };
          db.onclose = () => {
            fastDbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          fastDbPromise = null;
          resolve(null);
        };
        req.onblocked = () => {
          resolve(null);
        };
      } catch (_) {
        fastDbPromise = null;
        resolve(null);
      }
    });
    return fastDbPromise;
  }

  /**
   * 開啟既有的歷史紀錄 IndexedDB（單例連線，不再每次寫入都重新 open）。
   */
  function openHistoryDB(dbName, storeName) {
    const key = `${dbName}::${storeName}`;
    if (historyDbPromise && historyDbKey === key) return historyDbPromise;
    if (typeof indexedDB === 'undefined') {
      return Promise.resolve(null);
    }
    historyDbKey = key;
    historyDbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(dbName, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            try { db.close(); } catch (_) {}
            historyDbPromise = null;
          };
          db.onclose = () => {
            historyDbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          historyDbPromise = null;
          resolve(null);
        };
      } catch (_) {
        historyDbPromise = null;
        resolve(null);
      }
    });
    return historyDbPromise;
  }

  async function writeHistoryToSingletonIDB(dbName, storeName, recordKey, jsonString) {
    try {
      const db = await openHistoryDB(dbName, storeName);
      if (!db) return false;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([storeName], 'readwrite');
          const store = tx.objectStore(storeName);
          store.put(jsonString, recordKey);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    } catch (_) {
      return false;
    }
  }

  /**
   * 從既有的歷史紀錄 IndexedDB 單例連線讀取完整歷史快照字串。
   */
  async function readHistoryFromSingletonIDB(dbName, storeName, recordKey) {
    try {
      const db = await openHistoryDB(dbName, storeName);
      if (!db) return null;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([storeName], 'readonly');
          const req = tx.objectStore(storeName).get(recordKey);
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    } catch (_) {
      return null;
    }
  }

  async function putNoteContent(noteObj) {
    if (!noteObj || !noteObj.id) return false;
    try {
      const db = await openFastStoreDB();
      if (!db) return false;
      const bodyStr = typeof noteObj._cachedBody === 'string'
        ? noteObj._cachedBody
        : (typeof noteObj.content === 'string' ? noteObj.content : '');
      const htmlStr = typeof noteObj._cachedHtml === 'string' ? noteObj._cachedHtml : '';
      const record = {
        id: String(noteObj.id),
        name: noteObj.name || '',
        _cachedBody: bodyStr,
        _cachedHtml: htmlStr,
        _cachedMeta: noteObj._cachedMeta || noteObj.meta || null,
        modifiedTime: noteObj.modifiedTime || new Date().toISOString(),
        updatedAt: Date.now(),
        contentHash: fnv1aHash(bodyStr + '|' + htmlStr)
      };
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_NOTE_CONTENTS], 'readwrite');
          tx.objectStore(STORE_NOTE_CONTENTS).put(record);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    } catch (_) {
      return false;
    }
  }

  async function putNoteContentsBatch(noteObjs) {
    if (!Array.isArray(noteObjs) || noteObjs.length === 0) return false;
    try {
      const db = await openFastStoreDB();
      if (!db) return false;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_NOTE_CONTENTS], 'readwrite');
          const store = tx.objectStore(STORE_NOTE_CONTENTS);
          const now = Date.now();
          for (let i = 0; i < noteObjs.length; i++) {
            const n = noteObjs[i];
            if (!n || !n.id) continue;
            const bodyStr = typeof n._cachedBody === 'string'
              ? n._cachedBody
              : (typeof n.content === 'string' ? n.content : '');
            const htmlStr = typeof n._cachedHtml === 'string' ? n._cachedHtml : '';
            if (!bodyStr && !htmlStr) continue;
            store.put({
              id: String(n.id),
              name: n.name || '',
              _cachedBody: bodyStr,
              _cachedHtml: htmlStr,
              _cachedMeta: n._cachedMeta || n.meta || null,
              modifiedTime: n.modifiedTime || new Date().toISOString(),
              updatedAt: now,
              contentHash: fnv1aHash(bodyStr + '|' + htmlStr)
            });
          }
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    } catch (_) {
      return false;
    }
  }

  /**
   * 排程批次寫入筆記內文至 FastStore IDB（合併短時間多次寫入）。
   */
  function scheduleNoteContentWrite(noteObj) {
    if (!noteObj || !noteObj.id) return;
    const hasBody = typeof noteObj._cachedBody === 'string' || typeof noteObj._cachedHtml === 'string' || typeof noteObj.content === 'string';
    if (!hasBody) return;
    pendingNoteWrites.set(String(noteObj.id), noteObj);
    if (pendingNoteWriteTimer) return;
    pendingNoteWriteTimer = setTimeout(() => {
      pendingNoteWriteTimer = null;
      const batch = Array.from(pendingNoteWrites.values());
      pendingNoteWrites.clear();
      if (batch.length > 0) {
        putNoteContentsBatch(batch);
      }
    }, 80);
  }

  async function getNoteContent(noteId) {
    if (!noteId) return null;
    try {
      const db = await openFastStoreDB();
      if (!db) return null;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_NOTE_CONTENTS], 'readonly');
          const req = tx.objectStore(STORE_NOTE_CONTENTS).get(String(noteId));
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    } catch (_) {
      return null;
    }
  }

  async function getAllNoteContentsMap() {
    const map = {};
    try {
      const db = await openFastStoreDB();
      if (!db) return map;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_NOTE_CONTENTS], 'readonly');
          const req = tx.objectStore(STORE_NOTE_CONTENTS).getAll();
          req.onsuccess = () => {
            const list = req.result || [];
            for (let i = 0; i < list.length; i++) {
              const row = list[i];
              if (row && row.id && (typeof row._cachedBody === 'string' || typeof row._cachedHtml === 'string' || typeof row.content === 'string')) {
                map[row.id] = row;
              }
            }
            resolve(map);
          };
          req.onerror = () => resolve(map);
        } catch (_) {
          resolve(map);
        }
      });
    } catch (_) {
      return map;
    }
  }

  async function deleteNoteContent(noteId) {
    if (!noteId) return false;
    try {
      const db = await openFastStoreDB();
      if (!db) return false;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_NOTE_CONTENTS], 'readwrite');
          tx.objectStore(STORE_NOTE_CONTENTS).delete(String(noteId));
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    } catch (_) {
      return false;
    }
  }

  async function putNoteDraft(draftObj) {
    const keyId = draftObj && (draftObj.id || draftObj.noteId);
    if (!draftObj || !keyId) return false;
    try {
      const db = await openFastStoreDB();
      if (!db) return false;
      const htmlStr = typeof draftObj.html === 'string'
        ? draftObj.html
        : (typeof draftObj.content === 'string' ? draftObj.content : '');
      const ts = draftObj.updatedAt || draftObj.timestamp || Date.now();
      const record = {
        id: String(keyId),
        noteId: String(draftObj.noteId || keyId),
        title: draftObj.title || draftObj.name || '',
        name: draftObj.name || draftObj.title || '',
        html: htmlStr,
        content: htmlStr,
        meta: draftObj.meta || null,
        updatedAt: ts,
        timestamp: ts,
        synced: !!draftObj.synced,
        noteUpdatedAt: draftObj.noteUpdatedAt || null
      };
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_NOTE_DRAFTS], 'readwrite');
          tx.objectStore(STORE_NOTE_DRAFTS).put(record);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    } catch (_) {
      return false;
    }
  }

  async function getNoteDraft(noteId) {
    if (!noteId) return null;
    try {
      const db = await openFastStoreDB();
      if (!db) return null;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_NOTE_DRAFTS], 'readonly');
          const req = tx.objectStore(STORE_NOTE_DRAFTS).get(String(noteId));
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    } catch (_) {
      return null;
    }
  }

  async function getAllNoteDrafts() {
    try {
      const db = await openFastStoreDB();
      if (!db) return [];
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_NOTE_DRAFTS], 'readonly');
          const req = tx.objectStore(STORE_NOTE_DRAFTS).getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => resolve([]);
        } catch (_) {
          resolve([]);
        }
      });
    } catch (_) {
      return [];
    }
  }

  async function markNoteDraftSynced(noteId) {
    if (!noteId) return false;
    const existing = await getNoteDraft(noteId);
    if (!existing) return false;
    existing.synced = true;
    return putNoteDraft(existing);
  }

  async function deleteNoteDraft(noteId) {
    if (!noteId) return false;
    try {
      const db = await openFastStoreDB();
      if (!db) return false;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_NOTE_DRAFTS], 'readwrite');
          tx.objectStore(STORE_NOTE_DRAFTS).delete(String(noteId));
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    } catch (_) {
      return false;
    }
  }

  async function putBlob(key, value) {
    if (!key) return false;
    try {
      const db = await openFastStoreDB();
      if (!db) return false;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_WORKSPACE_BLOBS], 'readwrite');
          tx.objectStore(STORE_WORKSPACE_BLOBS).put({ key: String(key), value, updatedAt: Date.now() });
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    } catch (_) {
      return false;
    }
  }

  async function getBlob(key) {
    if (!key) return null;
    try {
      const db = await openFastStoreDB();
      if (!db) return null;
      return await new Promise((resolve) => {
        try {
          const tx = db.transaction([STORE_WORKSPACE_BLOBS], 'readonly');
          const req = tx.objectStore(STORE_WORKSPACE_BLOBS).get(String(key));
          req.onsuccess = () => resolve(req.result ? req.result.value : null);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    } catch (_) {
      return null;
    }
  }

  /**
   * 建構給 localStorage 用的輕量歷史快照（保留最新最多 12 步且總長度不超過 350KB），
   * 完整 100 步仍會安全寫入 IndexedDB (`lvi_action_history_db_v299`)。
   */
  function buildSlimHistoryPayload(serializedFullRecords, maxStepsForLs, maxCharsForLs) {
    const limitSteps = maxStepsForLs || 12;
    const limitChars = maxCharsForLs || 350000;
    const total = Array.isArray(serializedFullRecords) ? serializedFullRecords.length : 0;
    let sliceCount = Math.min(total, limitSteps);
    while (sliceCount >= 1) {
      const sub = serializedFullRecords.slice(total - sliceCount);
      const json = JSON.stringify({
        version: 1,
        savedAt: new Date().toISOString(),
        records: sub
      });
      if (json.length <= limitChars || sliceCount === 1) {
        return json;
      }
      sliceCount = Math.max(1, Math.floor(sliceCount / 2));
    }
    return JSON.stringify({ version: 1, savedAt: new Date().toISOString(), records: [] });
  }

  function clearHistoryTimers() {
    if (pendingHistoryTimer) {
      clearTimeout(pendingHistoryTimer);
      pendingHistoryTimer = null;
    }
    if (pendingHistoryIdleId && typeof global.cancelIdleCallback === 'function') {
      try { global.cancelIdleCallback(pendingHistoryIdleId); } catch (_) {}
      pendingHistoryIdleId = null;
    }
  }

  function flushPendingNoteWritesNow() {
    if (pendingNoteWriteTimer) {
      clearTimeout(pendingNoteWriteTimer);
      pendingNoteWriteTimer = null;
    }
    if (pendingNoteWrites.size > 0) {
      const batch = Array.from(pendingNoteWrites.values());
      pendingNoteWrites.clear();
      putNoteContentsBatch(batch);
    }
  }

  function flushPersistentHistoryNow() {
    flushPendingNoteWritesNow();
    clearHistoryTimers();
    const runner = pendingHistoryRunner;
    pendingHistoryRunner = null;
    if (typeof runner === 'function') {
      try { runner(); } catch (err) { console.warn('[VINStorageEngine] flush history error:', err); }
    }
  }

  function ensureHistoryUnloadHooks() {
    if (historyFlushBound || typeof global.addEventListener !== 'function') return;
    historyFlushBound = true;
    const handleLeave = () => {
      flushPersistentHistoryNow();
    };
    global.addEventListener('pagehide', handleLeave);
    global.addEventListener('beforeunload', handleLeave);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          handleLeave();
        }
      });
    }
  }

  /**
   * 1500ms + 瀏覽器閒置期節流排程歷史快照落盤，避免每次按鍵或操作阻塞主執行緒。
   */
  function schedulePersistentHistorySave(runnerFn, delayMs) {
    ensureHistoryUnloadHooks();
    pendingHistoryRunner = runnerFn;
    clearHistoryTimers();
    const wait = typeof delayMs === 'number' ? delayMs : 1500;
    pendingHistoryTimer = setTimeout(() => {
      pendingHistoryTimer = null;
      const runNow = () => {
        pendingHistoryIdleId = null;
        const fn = pendingHistoryRunner;
        pendingHistoryRunner = null;
        if (typeof fn === 'function') {
          try { fn(); } catch (err) { console.warn('[VINStorageEngine] deferred history save error:', err); }
        }
      };
      if (typeof global.requestIdleCallback === 'function') {
        pendingHistoryIdleId = global.requestIdleCallback(runNow, { timeout: 600 });
      } else {
        runNow();
      }
    }, wait);
  }

  /**
   * 單例 TurndownService 快取，避免重複建構規則物件造成卡頓。
   */
  function getTurndownService(options) {
    if (typeof global.TurndownService !== 'function') return null;
    const opts = options || { headingStyle: 'atx', codeBlockStyle: 'fenced' };
    const key = JSON.stringify(opts);
    if (cachedTurndown && cachedTurndownKey === key) {
      return cachedTurndown;
    }
    const td = new global.TurndownService(opts);
    td.addRule('highlight', {
      filter: (node) => node.nodeName === 'SPAN' && (node.style.backgroundColor || node.className.includes('bg-')),
      replacement: (content) => `==${content}==`
    });
    td.addRule('checkbox', {
      filter: (node) => node.nodeName === 'INPUT' && node.type === 'checkbox',
      replacement: (_content, node) => (node.checked ? '[x] ' : '[ ] ')
    });
    cachedTurndown = td;
    cachedTurndownKey = key;
    return td;
  }

  /**
   * 單次建構寫入輕量化 SWR 快照：
   * - 工作區設定維持完整（含所有機型/標籤/待辦/案件與刪除墓碑），僅在 FNV-1a 指紋變動時寫入 localStorage。
   * - `lvi_swr_notes_v1` 僅存筆記中繼資料索引（含 hasCachedContent 旗標與 bodyPreview），不再塞入巨型 HTML 內文。
   * - 實際筆記內文由 IndexedDB (`LVI_Note_FastStore_IDB.note_contents`) 分片承擔。
   */
  function writeSlimSwrSnapshot(params) {
    const {
      swrWorkspaceKey,
      swrNotesKey,
      workspacePayload,
      notesList,
      isSkeletonFn,
      safeSetLocalStorageFn
    } = params;

    let updated = false;
    try {
      const wsJson = JSON.stringify(workspacePayload);
      const wsHash = fnv1aHash(wsJson);
      if (wsHash !== lastWorkspaceHash) {
        const ok = safeSetLocalStorageFn(swrWorkspaceKey, wsJson);
        if (ok) {
          lastWorkspaceHash = wsHash;
          updated = true;
        }
      }
    } catch (e) {
      console.warn('[VINStorageEngine] write workspace SWR failed:', e);
    }

    try {
      const slimNotes = [];
      const contentBatch = [];
      const list = Array.isArray(notesList) ? notesList : [];
      for (let i = 0; i < list.length; i++) {
        const n = list[i];
        if (!n || !n.id) continue;
        const body = typeof n._cachedBody === 'string' ? n._cachedBody : '';
        const html = typeof n._cachedHtml === 'string' ? n._cachedHtml : '';
        const hasValidBody = (!!body && (!isSkeletonFn || !isSkeletonFn(body))) || (!!html && (!isSkeletonFn || !isSkeletonFn(html)));
        slimNotes.push({
          id: n.id,
          name: n.name || '',
          modifiedTime: n.modifiedTime || '',
          createdTime: n.createdTime || '',
          meta: n.meta || null,
          description: n.description || '',
          hasCachedContent: hasValidBody
        });
        if (hasValidBody) {
          contentBatch.push({
            id: n.id,
            name: n.name || '',
            _cachedBody: body,
            _cachedHtml: html,
            _cachedMeta: n._cachedMeta || n.meta || null,
            modifiedTime: n.modifiedTime || ''
          });
        }
      }

      const notesPayload = {
        ts: Date.now(),
        slimVersion: 2,
        notes: slimNotes
      };
      const notesJson = JSON.stringify(notesPayload);
      const stableHash = fnv1aHash(JSON.stringify(slimNotes));
      if (stableHash !== lastNotesMetaHash) {
        const ok = safeSetLocalStorageFn(swrNotesKey, notesJson);
        if (ok) {
          lastNotesMetaHash = stableHash;
          updated = true;
        }
      }

      if (contentBatch.length > 0) {
        for (let i = 0; i < contentBatch.length; i++) {
          scheduleNoteContentWrite(contentBatch[i]);
        }
      }
    } catch (e) {
      console.warn('[VINStorageEngine] write slim notes SWR failed:', e);
    }
    return updated;
  }

  /**
   * 啟動時從 L2 FastStore 補全筆記快取，並將舊版塞在 lvi_swr_notes_v1 中的內文無痛遷移至 IndexedDB。
   */
  async function hydrateNotesFromFastStore(params) {
    const {
      notesList,
      swrNotesKey,
      isSkeletonFn,
      safeJsonParseFn,
      safeSetLocalStorageFn
    } = params;

    const list = Array.isArray(notesList) ? notesList : [];
    const byId = new Map();
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].id) byId.set(list[i].id, list[i]);
    }

    let migratedCount = 0;
    try {
      const raw = global.localStorage ? global.localStorage.getItem(swrNotesKey) : null;
      const parsed = raw ? safeJsonParseFn(raw, null) : null;
      if (parsed && Array.isArray(parsed.notes) && !parsed.slimVersion) {
        const toMigrate = [];
        const slimmed = [];
        for (let i = 0; i < parsed.notes.length; i++) {
          const oldNote = parsed.notes[i];
          if (!oldNote || !oldNote.id) continue;
          const body = typeof oldNote._cachedBody === 'string'
            ? oldNote._cachedBody
            : (typeof oldNote.cachedContent === 'string' ? oldNote.cachedContent : '');
          const html = typeof oldNote._cachedHtml === 'string' ? oldNote._cachedHtml : '';
          const validBody = !!body && (!isSkeletonFn || !isSkeletonFn(body));
          const validHtml = !!html && (!isSkeletonFn || !isSkeletonFn(html));
          if (validBody || validHtml) {
            toMigrate.push({
              id: oldNote.id,
              name: oldNote.name || '',
              _cachedBody: validBody ? body : '',
              _cachedHtml: validHtml ? html : '',
              _cachedMeta: oldNote._cachedMeta || oldNote.meta || null,
              modifiedTime: oldNote.modifiedTime || ''
            });
            const mem = byId.get(oldNote.id);
            if (mem) {
              if (validBody && !mem._cachedBody) mem._cachedBody = body;
              if (validHtml && !mem._cachedHtml) mem._cachedHtml = html;
              if (!mem._cachedMeta && (oldNote._cachedMeta || oldNote.meta)) {
                mem._cachedMeta = oldNote._cachedMeta || oldNote.meta;
              }
            }
          }
          slimmed.push({
            id: oldNote.id,
            name: oldNote.name || '',
            modifiedTime: oldNote.modifiedTime || '',
            createdTime: oldNote.createdTime || '',
            meta: oldNote.meta || null,
            description: oldNote.description || '',
            hasCachedContent: validBody || validHtml
          });
        }
        if (toMigrate.length > 0) {
          await putNoteContentsBatch(toMigrate);
          migratedCount = toMigrate.length;
        }
        if (typeof safeSetLocalStorageFn === 'function') {
          safeSetLocalStorageFn(swrNotesKey, JSON.stringify({
            ts: parsed.ts || Date.now(),
            slimVersion: 2,
            notes: slimmed
          }));
        }
      }
    } catch (e) {
      console.warn('[VINStorageEngine] migrate legacy SWR bodies failed:', e);
    }

    let hydratedCount = 0;
    try {
      const idbMap = await getAllNoteContentsMap();
      for (let i = 0; i < list.length; i++) {
        const n = list[i];
        if (!n || !n.id) continue;
        const row = idbMap[n.id];
        if (!row) continue;
        const rowBody = typeof row._cachedBody === 'string' ? row._cachedBody : (typeof row.content === 'string' ? row.content : '');
        const rowHtml = typeof row._cachedHtml === 'string' ? row._cachedHtml : '';
        const bodyValid = !!rowBody && (!isSkeletonFn || !isSkeletonFn(rowBody));
        const htmlValid = !!rowHtml && (!isSkeletonFn || !isSkeletonFn(rowHtml));
        let applied = false;
        if (bodyValid && (!n._cachedBody || (isSkeletonFn && isSkeletonFn(n._cachedBody)))) {
          n._cachedBody = rowBody;
          applied = true;
        }
        if (htmlValid && (!n._cachedHtml || (isSkeletonFn && isSkeletonFn(n._cachedHtml)))) {
          n._cachedHtml = rowHtml;
          applied = true;
        }
        if (!n._cachedMeta && row._cachedMeta) {
          n._cachedMeta = row._cachedMeta;
        }
        if (applied) hydratedCount++;
      }
    } catch (e) {
      console.warn('[VINStorageEngine] hydrate from FastStore IDB failed:', e);
    }

    return { migratedCount, hydratedCount };
  }

  function getUrgencyWeight(note, todoItems, caseItems) {
    const urg = String((note && note.meta && note.meta.urgency) || '');
    let base = 0;
    if (urg.includes('特急')) base = 500;
    else if (urg.includes('高急迫')) base = 400;
    else if (urg.includes('常規')) base = 300;
    else if (urg.includes('低急迫')) base = 200;
    else if (urg.includes('一般筆記')) base = 100;

    if (note && note.id) {
      const nid = note.id;
      if (Array.isArray(todoItems)) {
        for (let i = 0; i < todoItems.length; i++) {
          const t = todoItems[i];
          if (t && !t.done && (t.linkedNoteId === nid || (Array.isArray(t.linkedNoteIds) && t.linkedNoteIds.includes(nid)))) {
            base += 20;
          }
        }
      }
      if (Array.isArray(caseItems)) {
        for (let i = 0; i < caseItems.length; i++) {
          const c = caseItems[i];
          if (c && !String(c.status || '').includes('結案') && (c.linkedNoteId === nid || (Array.isArray(c.linkedNoteIds) && c.linkedNoteIds.includes(nid)))) {
            base += 20;
          }
        }
      }
    }
    return base;
  }

  /**
   * 筆記列表排序核心（置頂永遠優先）。
   */
  function sortNotesList(notes, sortMode, options) {
    const list = Array.isArray(notes) ? notes.slice() : [];
    const opts = options || {};
    const pinnedSet = new Set(Array.isArray(opts.pinnedNotes) ? opts.pinnedNotes : []);
    const mode = sortMode || 'modified';

    list.sort((a, b) => {
      const aPinned = (a && a.meta && a.meta.pinned) || pinnedSet.has(a && a.id) ? 1 : 0;
      const bPinned = (b && b.meta && b.meta.pinned) || pinnedSet.has(b && b.id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;

      if (mode === 'title') {
        const aName = ((a && a.name) || '').replace(/\.md$/i, '');
        const bName = ((b && b.name) || '').replace(/\.md$/i, '');
        return aName.localeCompare(bName, 'zh-Hant-TW');
      }

      if (mode === 'urgency') {
        const diff = getUrgencyWeight(b, opts.todoItems, opts.caseItems) - getUrgencyWeight(a, opts.todoItems, opts.caseItems);
        if (diff !== 0) return diff;
      }

      const aTime = a && a.modifiedTime ? Date.parse(a.modifiedTime) || 0 : 0;
      const bTime = b && b.modifiedTime ? Date.parse(b.modifiedTime) || 0 : 0;
      return bTime - aTime;
    });

    return list;
  }

  /**
   * 零遺失筆記工作區整理與瘦身引擎 (v3.8.0)
   *
   * 執行動作：
   * 1. 將舊版塞在 localStorage (`lvi_swr_notes_v1`) 的巨型筆記內文遷入 L2 FastStore IndexedDB。
   * 2. 清理已同步 (`synced === true`) 且超過 24 小時（或已殘留為骨架屏）的 `lvi_draft_*` 與 IDB 草稿；
   *    **嚴格保留所有 `synced === false` 未同步草稿及所有 `lvi_emergency_draft_*` 緊急備份**。
   * 3. 清除記憶體中夾帶的骨架屏快取（僅清空殘留骨架字串，不刪除筆記本體）。
   * 4. 對筆記陣列依 id 去重（優先保留較新的 `modifiedTime` 與有效 `cachedContent`），並修剪標籤/機型垃圾資料。
   */
  async function runNoteWorkspaceCleanupV380(params) {
    const {
      notesList,
      swrNotesKey,
      draftPrefix,
      isSkeletonFn,
      safeJsonParseFn,
      safeSetLocalStorageFn,
      sanitizeCategoriesFn
    } = params;

    const report = {
      cleanedSyncedDrafts: 0,
      migratedSwrBodies: 0,
      dedupedNotes: 0,
      clearedSkeletonCaches: 0,
      trimmedStaleDraftsInIdb: 0,
      freedBytesApprox: 0
    };

    const prefix = draftPrefix || 'lvi_draft_';
    const oneDayMs = 24 * 60 * 60 * 1000;
    const now = Date.now();

    // 1. 遷移舊版 SWR 內文至 IndexedDB 並瘦身
    const hydrateRes = await hydrateNotesFromFastStore({
      notesList,
      swrNotesKey,
      isSkeletonFn,
      safeJsonParseFn,
      safeSetLocalStorageFn
    });
    report.migratedSwrBodies = hydrateRes.migratedCount || 0;

    // 2. 清理超過 24 小時的「已同步」草稿（絕不動未同步草稿及緊急備份 lvi_emergency_draft_*）
    try {
      if (global.localStorage) {
        const keysToInspect = [];
        for (let i = 0; i < global.localStorage.length; i++) {
          const k = global.localStorage.key(i);
          if (k && k.startsWith(prefix)) keysToInspect.push(k);
        }
        for (let i = 0; i < keysToInspect.length; i++) {
          const key = keysToInspect[i];
          const raw = global.localStorage.getItem(key);
          if (!raw) continue;
          const draft = safeJsonParseFn(raw, null);
          if (!draft) continue;
          // 鐵律：未同步草稿絕對不刪除
          if (draft.synced !== true) continue;
          const age = now - (Number(draft.updatedAt || draft.timestamp) || 0);
          const draftContent = draft.html || draft.content || '';
          const isSkeleton = isSkeletonFn && typeof draftContent === 'string' && isSkeletonFn(draftContent);
          if (isSkeleton || age > oneDayMs) {
            report.freedBytesApprox += raw.length * 2;
            global.localStorage.removeItem(key);
            report.cleanedSyncedDrafts++;
          }
        }
      }
    } catch (e) {
      console.warn('[VINStorageEngine] cleanup localStorage drafts failed:', e);
    }

    try {
      const idbDrafts = await getAllNoteDrafts();
      for (let i = 0; i < idbDrafts.length; i++) {
        const d = idbDrafts[i];
        if (!d || d.synced !== true) continue;
        const draftContent = d.html || d.content || '';
        const isSkeleton = isSkeletonFn && typeof draftContent === 'string' && isSkeletonFn(draftContent);
        const age = now - (Number(d.updatedAt || d.timestamp) || 0);
        if (isSkeleton || age > oneDayMs) {
          await deleteNoteDraft(d.id);
          report.trimmedStaleDraftsInIdb++;
        }
      }
    } catch (e) {
      console.warn('[VINStorageEngine] cleanup IDB drafts failed:', e);
    }

    // 3. 去重筆記陣列與清除記憶體骨架殘留（無遺失）
    if (Array.isArray(notesList)) {
      const seen = new Map();
      const deduped = [];
      for (let i = 0; i < notesList.length; i++) {
        const note = notesList[i];
        if (!note || !note.id) continue;
        if (note._cachedBody && isSkeletonFn && isSkeletonFn(note._cachedBody)) {
          delete note._cachedBody;
          report.clearedSkeletonCaches++;
        }
        if (note._cachedHtml && isSkeletonFn && isSkeletonFn(note._cachedHtml)) {
          delete note._cachedHtml;
          report.clearedSkeletonCaches++;
        }
        const existing = seen.get(note.id);
        if (!existing) {
          seen.set(note.id, note);
          deduped.push(note);
        } else {
          report.dedupedNotes++;
          const exTime = Date.parse(existing.modifiedTime || '') || 0;
          const curTime = Date.parse(note.modifiedTime || '') || 0;
          if (!existing._cachedBody && note._cachedBody) existing._cachedBody = note._cachedBody;
          if (!existing._cachedHtml && note._cachedHtml) existing._cachedHtml = note._cachedHtml;
          if (curTime > exTime) {
            existing.modifiedTime = note.modifiedTime;
            if (note.name) existing.name = note.name;
            if (note._cachedBody) existing._cachedBody = note._cachedBody;
            if (note._cachedHtml) existing._cachedHtml = note._cachedHtml;
          }
        }
      }
      if (report.dedupedNotes > 0) {
        notesList.length = 0;
        for (let i = 0; i < deduped.length; i++) notesList.push(deduped[i]);
      }
    }

    // 4. 清理空標籤與墓碑殘留
    if (typeof sanitizeCategoriesFn === 'function') {
      try { sanitizeCategoriesFn(); } catch (_) {}
    }

    return report;
  }

  global.VINStorageEngine = {
    FAST_IDB_NAME,
    STORE_NOTE_CONTENTS,
    STORE_NOTE_DRAFTS,
    STORE_WORKSPACE_BLOBS,
    fnv1aHash,
    openFastStoreDB,
    openHistoryDB,
    writeHistoryToSingletonIDB,
    readHistoryFromSingletonIDB,
    putNoteContent,
    putNoteContentsBatch,
    scheduleNoteContentWrite,
    flushPendingNoteWritesNow,
    getNoteContent,
    getAllNoteContentsMap,
    deleteNoteContent,
    putNoteDraft,
    getNoteDraft,
    getAllNoteDrafts,
    markNoteDraftSynced,
    deleteNoteDraft,
    putBlob,
    getBlob,
    buildSlimHistoryPayload,
    schedulePersistentHistorySave,
    flushPersistentHistoryNow,
    getTurndownService,
    writeSlimSwrSnapshot,
    hydrateNotesFromFastStore,
    sortNotesList,
    runNoteWorkspaceCleanupV380
  };
})(typeof window !== 'undefined' ? window : globalThis);
