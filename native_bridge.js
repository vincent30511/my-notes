/**
 * VIN NOTE 原生跨平台橋接層 (Web / Android Capacitor / Windows Tauri)
 * 職責：
 * 1. 偵測目前執行環境 (web / android / windows)
 * 2. 提供系統瀏覽器安全 Google OAuth 橋接（避免 WebView 被 Google 封鎖，並支援 intent:// / ?query / #hash / 剪貼簿自動接續）
 * 3. 提供 Android 原生 720P 相機拍攝轉 File 物件與狀態列沉浸式設定
 */
(function () {
  const DEFAULT_BRIDGE_URL = 'https://vincent30511.github.io/my-notes/oauth_bridge.html';
  const ANDROID_OAUTH_RETURN_URL = 'vinnote://oauth-callback';

  let activeManualCallbackConsumer = null;

  function getCapacitorObj() {
    return (typeof window !== 'undefined' && window.Capacitor) ? window.Capacitor : null;
  }

  function getTauriInvoke() {
    if (typeof window === 'undefined') return null;
    if (window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function') {
      return window.__TAURI__.core.invoke;
    }
    if (window.__TAURI_INTERNALS__ && typeof window.__TAURI_INTERNALS__.invoke === 'function') {
      return window.__TAURI_INTERNALS__.invoke;
    }
    return null;
  }

  function getPlatform() {
    const cap = getCapacitorObj();
    if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
      const p = typeof cap.getPlatform === 'function' ? cap.getPlatform() : 'android';
      return p === 'ios' ? 'ios' : 'android';
    }
    if (typeof window !== 'undefined' && (window.__TAURI_INTERNALS__ || window.__TAURI__)) {
      return 'windows';
    }
    return 'web';
  }

  function isNative() {
    return getPlatform() !== 'web';
  }

  function getDeviceLabel() {
    const p = getPlatform();
    if (p === 'android') return 'VIN NOTE Android App';
    if (p === 'windows') return 'VIN NOTE Windows 桌面版';
    if (p === 'ios') return 'VIN NOTE iOS App';
    return null;
  }

  function getOAuthBridgeBaseUrl() {
    try {
      const custom = localStorage.getItem('vin_oauth_bridge_url');
      if (custom && /^https?:\/\//i.test(custom.trim())) {
        return custom.trim();
      }
    } catch (e) {}
    return DEFAULT_BRIDGE_URL;
  }

  function generateNonce() {
    try {
      const arr = new Uint8Array(16);
      crypto.getRandomValues(arr);
      return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      return 'nonce_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    }
  }

  /**
   * 同時解析 ?query 與 #hash（並排除 Android #Intent;... 區段），確保所有回呼格式皆正確讀取
   */
  function parseOAuthCallbackUrl(urlStr) {
    try {
      const raw = String(urlStr || '').trim();
      const hashIdx = raw.indexOf('#');
      const queryIdx = raw.indexOf('?');

      let queryPart = '';
      if (queryIdx !== -1) {
        const queryEnd = hashIdx !== -1 && hashIdx > queryIdx ? hashIdx : raw.length;
        queryPart = raw.slice(queryIdx + 1, queryEnd);
      }

      let hashPart = '';
      if (hashIdx !== -1) {
        const afterHash = raw.slice(hashIdx + 1);
        if (!/^Intent;/i.test(afterHash)) {
          hashPart = afterHash;
        }
      }

      const qp = new URLSearchParams(queryPart);
      const hp = new URLSearchParams(hashPart);
      const pick = (k) => hp.get(k) || qp.get(k) || '';

      let directToken = pick('access_token');
      // 支援使用者手動貼上純 access_token 字串（以 ya29. 開頭）
      if (!directToken && /^ya29\./.test(raw)) {
        directToken = raw;
      }

      return {
        access_token: directToken,
        expires_in: parseInt(pick('expires_in') || '3600', 10) || 3600,
        state: pick('state'),
        error: pick('error')
      };
    } catch (e) {
      return { access_token: '', expires_in: 3600, state: '', error: 'parse_error' };
    }
  }

  function submitManualOAuthCallback(rawText) {
    if (typeof activeManualCallbackConsumer === 'function') {
      return Boolean(activeManualCallbackConsumer(String(rawText || ''), true));
    }
    return false;
  }

  function getVinSyncPlugin() {
    const cap = getCapacitorObj();
    return (cap && cap.Plugins && cap.Plugins.VinSync) ? cap.Plugins.VinSync : null;
  }

  async function getNativeOAuthStatus() {
    const platform = getPlatform();
    if (platform === 'windows') {
      const invoke = getTauriInvoke();
      if (!invoke) return { configured: false, has_refresh_token: false, expires_at_ms: 0 };
      try {
        return await invoke('get_native_oauth_status');
      } catch (e) {
        return { configured: false, has_refresh_token: false, expires_at_ms: 0 };
      }
    }
    if (platform === 'android' || platform === 'ios') {
      const plugin = getVinSyncPlugin();
      if (!plugin || typeof plugin.getNativeOAuthStatus !== 'function') {
        return { configured: false, has_refresh_token: false, expires_at_ms: 0 };
      }
      try {
        return await plugin.getNativeOAuthStatus();
      } catch (e) {
        return { configured: false, has_refresh_token: false, expires_at_ms: 0 };
      }
    }
    return { configured: false, has_refresh_token: false, expires_at_ms: 0 };
  }

  async function startNativeGoogleOAuth(options = {}) {
    const platform = getPlatform();
    const hint = options.hint || '';
    const prompt = options.prompt || 'select_account consent';
    if (platform === 'windows') {
      return await requireTauriInvoke()('start_native_google_oauth', { hint, prompt });
    }
    if (platform === 'android' || platform === 'ios') {
      const plugin = getVinSyncPlugin();
      if (!plugin || typeof plugin.startNativeOAuth !== 'function') {
        throw new Error('Android 原生 OAuth 外掛尚未就緒');
      }
      return await plugin.startNativeOAuth({ hint, prompt });
    }
    throw new Error('非原生環境不支援原生 PKCE OAuth');
  }

  async function refreshNativeGoogleOAuth() {
    const platform = getPlatform();
    if (platform === 'windows') {
      const invoke = getTauriInvoke();
      if (!invoke) return { ok: false, expires_in: 0, expires_at_ms: 0, invalid_grant: false, error: 'bridge_unavailable' };
      try {
        return await invoke('refresh_native_google_oauth');
      } catch (e) {
        return { ok: false, expires_in: 0, expires_at_ms: 0, invalid_grant: false, error: String(e) };
      }
    }
    if (platform === 'android' || platform === 'ios') {
      const plugin = getVinSyncPlugin();
      if (!plugin || typeof plugin.refreshNativeOAuthToken !== 'function') {
        return { ok: false, expires_in: 0, expires_at_ms: 0, invalid_grant: false, error: 'plugin_unavailable' };
      }
      try {
        return await plugin.refreshNativeOAuthToken();
      } catch (e) {
        return { ok: false, expires_in: 0, expires_at_ms: 0, invalid_grant: false, error: String(e) };
      }
    }
    return { ok: false, expires_in: 0, expires_at_ms: 0, invalid_grant: false, error: 'web_platform' };
  }

  async function clearNativeGoogleOAuth() {
    const platform = getPlatform();
    try {
      if (platform === 'windows') {
        const invoke = getTauriInvoke();
        if (invoke) await invoke('clear_native_oauth_tokens');
        return true;
      }
      if (platform === 'android' || platform === 'ios') {
        const plugin = getVinSyncPlugin();
        if (plugin && typeof plugin.clearNativeOAuthTokens === 'function') {
          await plugin.clearNativeOAuthTokens();
        }
        return true;
      }
    } catch (e) {}
    return false;
  }

  async function syncNativeAccessToken(opts = {}) {
    const platform = getPlatform();
    try {
      if (platform === 'windows') {
        const invoke = getTauriInvoke();
        if (invoke) {
          await invoke('sync_native_access_token', {
            accessToken: String(opts.access_token || ''),
            expiresAtMs: Number(opts.expires_at_ms || 0),
            email: opts.email || null
          });
          return true;
        }
      }
      if (platform === 'android' || platform === 'ios') {
        const plugin = getVinSyncPlugin();
        if (plugin && typeof plugin.syncNativeAccessToken === 'function') {
          await plugin.syncNativeAccessToken({
            access_token: String(opts.access_token || ''),
            expires_at_ms: Number(opts.expires_at_ms || 0),
            email: opts.email || ''
          });
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  async function enqueueNativeBackgroundSync(jobs) {
    const list = Array.isArray(jobs) ? jobs : [];
    const platform = getPlatform();
    if (platform === 'windows') {
      const invoke = getTauriInvoke();
      if (!invoke) return { pending_count: 0, is_flushing: false };
      return await invoke('enqueue_native_background_sync', { jobs: list });
    }
    if (platform === 'android' || platform === 'ios') {
      const plugin = getVinSyncPlugin();
      if (!plugin || typeof plugin.enqueueNativeBackgroundSync !== 'function') {
        return { pending_count: 0, is_flushing: false };
      }
      return await plugin.enqueueNativeBackgroundSync({ jobs: list });
    }
    return { pending_count: 0, is_flushing: false };
  }

  async function flushNativeBackgroundSync(maxWaitMs = 10000) {
    const platform = getPlatform();
    if (platform === 'windows') {
      const invoke = getTauriInvoke();
      if (!invoke) return { pending_count: 0, is_flushing: false };
      return await invoke('flush_native_background_sync', { maxWaitMs });
    }
    return await getNativeBackgroundSyncStatus();
  }

  async function consumeNativeBackgroundSyncResults() {
    const platform = getPlatform();
    try {
      if (platform === 'windows') {
        const invoke = getTauriInvoke();
        if (!invoke) return [];
        const res = await invoke('consume_native_background_sync_results');
        return Array.isArray(res) ? res : [];
      }
      if (platform === 'android' || platform === 'ios') {
        const plugin = getVinSyncPlugin();
        if (!plugin || typeof plugin.consumeNativeBackgroundSyncResults !== 'function') return [];
        const res = await plugin.consumeNativeBackgroundSyncResults();
        return (res && Array.isArray(res.results)) ? res.results : [];
      }
    } catch (e) {}
    return [];
  }

  async function getNativeBackgroundSyncStatus() {
    const platform = getPlatform();
    try {
      if (platform === 'windows') {
        const invoke = getTauriInvoke();
        if (!invoke) return { pending_count: 0, is_flushing: false };
        return await invoke('get_native_background_sync_status');
      }
      if (platform === 'android' || platform === 'ios') {
        const plugin = getVinSyncPlugin();
        if (!plugin || typeof plugin.getNativeBackgroundSyncStatus !== 'function') {
          return { pending_count: 0, is_flushing: false };
        }
        return await plugin.getNativeBackgroundSyncStatus();
      }
    } catch (e) {}
    return { pending_count: 0, is_flushing: false };
  }

  async function notifyWindowCloseFlushReady() {
    if (getPlatform() !== 'windows') return;
    const invoke = getTauriInvoke();
    if (invoke) {
      try { await invoke('notify_window_close_flush_ready'); } catch (e) {}
    }
  }

  async function onNativeWindowBlur(callback) {
    if (getPlatform() !== 'windows') return () => {};
    const listen = getTauriEventListen();
    if (!listen) return () => {};
    const unlisten = await listen('vin_native_window_blur', () => {
      if (typeof callback === 'function') callback();
    });
    return typeof unlisten === 'function' ? unlisten : () => {};
  }

  async function onNativeWindowClosing(callback) {
    if (getPlatform() !== 'windows') return () => {};
    const listen = getTauriEventListen();
    if (!listen) return () => {};
    const unlisten = await listen('vin_native_window_closing', () => {
      if (typeof callback === 'function') callback();
    });
    return typeof unlisten === 'function' ? unlisten : () => {};
  }

  async function onNativeAppBackground(callback) {
    const p = getPlatform();
    if (p !== 'android' && p !== 'ios') return () => {};
    const AppPlugin = getCapacitorObj() && getCapacitorObj().Plugins && getCapacitorObj().Plugins.App;
    if (!AppPlugin || typeof AppPlugin.addListener !== 'function') return () => {};
    const handles = [];
    try {
      const h1 = await AppPlugin.addListener('appStateChange', (st) => {
        if (st && st.isActive === false && typeof callback === 'function') callback();
      });
      handles.push(h1);
    } catch (e) {}
    try {
      const h2 = await AppPlugin.addListener('pause', () => {
        if (typeof callback === 'function') callback();
      });
      handles.push(h2);
    } catch (e) {}
    return () => {
      handles.forEach((h) => { try { h && h.remove && h.remove(); } catch (e) {} });
    };
  }

  async function onNativeAppResume(callback) {
    const p = getPlatform();
    if (p !== 'android' && p !== 'ios') return () => {};
    const AppPlugin = getCapacitorObj() && getCapacitorObj().Plugins && getCapacitorObj().Plugins.App;
    if (!AppPlugin || typeof AppPlugin.addListener !== 'function') return () => {};
    try {
      const h = await AppPlugin.addListener('appStateChange', (st) => {
        if (st && st.isActive === true && typeof callback === 'function') callback();
      });
      return () => { try { h && h.remove && h.remove(); } catch (e) {} };
    } catch (e) {
      return () => {};
    }
  }

  async function requestGoogleAccessToken(options = {}) {
    const platform = getPlatform();
    const clientId = options.clientId || '582047821145-ekcolq9q6at8p1r5308ia2jer44a7g1a.apps.googleusercontent.com';
    const hint = options.hint || 'vincent30511@gmail.com';
    const promptMode = options.prompt !== undefined ? String(options.prompt) : 'select_account';
    const bridgeUrl = getOAuthBridgeBaseUrl();
    const nonce = generateNonce();

    // 若已配置原生 OAuth Client ID（.env.oauth.local），優先走 PKCE + Refresh Token 永久靜默續權
    if (platform === 'windows' || platform === 'android' || platform === 'ios') {
      const nativeStatus = await getNativeOAuthStatus();
      if (nativeStatus && nativeStatus.configured) {
        const promptParts = promptMode
          .trim()
          .split(/\s+/)
          .filter((p) => p === 'select_account' || p === 'consent');
        if (!promptParts.includes('consent')) {
          promptParts.push('consent');
        }
        const safePrompt = Array.from(new Set(promptParts)).join(' ');
        const nativeRes = await startNativeGoogleOAuth({
          hint,
          prompt: safePrompt
        });
        if (!nativeRes || !nativeRes.access_token) {
          throw new Error('未取得原生 Google Access Token');
        }
        return {
          access_token: String(nativeRes.access_token),
          expires_in: parseInt(nativeRes.expires_in || '3600', 10) || 3600
        };
      }
    }

    if (platform === 'windows') {
      const invoke = getTauriInvoke();
      if (!invoke) {
        throw new Error('Windows Tauri 原生橋接尚未就緒');
      }
      const res = await invoke('start_google_oauth', {
        bridgeUrl,
        clientId,
        hint,
        prompt: promptMode,
        state: nonce
      });
      if (!res || !res.access_token) {
        throw new Error((res && res.error) || '未取得 Google Access Token');
      }
      if (res.state && res.state !== nonce) {
        throw new Error('OAuth state 驗證不符');
      }
      return {
        access_token: String(res.access_token),
        expires_in: parseInt(res.expires_in || '3600', 10) || 3600
      };
    }

    if (platform === 'android' || platform === 'ios') {
      const cap = getCapacitorObj();
      const Plugins = (cap && cap.Plugins) || {};
      const AppPlugin = Plugins.App;
      const BrowserPlugin = Plugins.Browser;
      if (!AppPlugin || typeof AppPlugin.addListener !== 'function') {
        throw new Error('缺少 Capacitor App 外掛，無法接收 OAuth 回呼');
      }

      const sep = bridgeUrl.includes('?') ? '&' : '?';
      const authUrl = `${bridgeUrl}${sep}return_to=${encodeURIComponent(ANDROID_OAUTH_RETURN_URL)}&state=${encodeURIComponent(nonce)}&client_id=${encodeURIComponent(clientId)}&hint=${encodeURIComponent(hint)}&prompt=${encodeURIComponent(promptMode)}&_t=${Date.now()}`;

      return await new Promise(async (resolve, reject) => {
        let settled = false;
        let urlListenerHandle = null;
        let stateListenerHandle = null;

        const onVisibilityChange = () => {
          if (!document.hidden && !settled) {
            void probeResumeSources();
          }
        };

        const cleanup = async () => {
          activeManualCallbackConsumer = null;
          clearTimeout(timeoutId);
          document.removeEventListener('visibilitychange', onVisibilityChange);
          if (urlListenerHandle && typeof urlListenerHandle.remove === 'function') {
            try { await urlListenerHandle.remove(); } catch (e) {}
          }
          if (stateListenerHandle && typeof stateListenerHandle.remove === 'function') {
            try { await stateListenerHandle.remove(); } catch (e) {}
          }
          if (BrowserPlugin && typeof BrowserPlugin.close === 'function') {
            try { await BrowserPlugin.close(); } catch (e) {}
          }
        };

        const tryConsumeCallbackUrl = (rawUrl, allowManualWithoutScheme = false) => {
          if (settled || !rawUrl) return false;
          const str = String(rawUrl).trim();
          const lower = str.toLowerCase();
          const looksLikeCallback =
            lower.includes(ANDROID_OAUTH_RETURN_URL) ||
            lower.includes('access_token=') ||
            (allowManualWithoutScheme && /^ya29\./.test(str));
          if (!looksLikeCallback) return false;

          const parsed = parseOAuthCallbackUrl(str);
          if (parsed.state && parsed.state !== nonce) return false;
          if (!parsed.error && !parsed.access_token) return false;

          settled = true;
          void cleanup();

          if (parsed.error) {
            reject(new Error(parsed.error));
          } else {
            resolve({
              access_token: parsed.access_token,
              expires_in: parsed.expires_in
            });
          }
          return true;
        };

        const probeResumeSources = async () => {
          if (settled) return;
          if (typeof AppPlugin.getLaunchUrl === 'function') {
            try {
              const launch = await AppPlugin.getLaunchUrl();
              if (launch && launch.url && tryConsumeCallbackUrl(launch.url)) return;
            } catch (e) {}
          }
          if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
            try {
              const clip = await navigator.clipboard.readText();
              if (clip && tryConsumeCallbackUrl(clip, false)) return;
            } catch (e) {}
          }
        };

        activeManualCallbackConsumer = tryConsumeCallbackUrl;
        document.addEventListener('visibilitychange', onVisibilityChange);

        const timeoutId = setTimeout(async () => {
          if (settled) return;
          settled = true;
          await cleanup();
          reject(new Error('Google 登入逾時，請重新點擊登入'));
        }, 180000);

        try {
          urlListenerHandle = await AppPlugin.addListener('appUrlOpen', (event) => {
            const incomingUrl = (event && event.url) ? String(event.url) : '';
            tryConsumeCallbackUrl(incomingUrl);
          });

          stateListenerHandle = await AppPlugin.addListener('appStateChange', (state) => {
            if (state && state.isActive && !settled) {
              void probeResumeSources();
            }
          });

          if (BrowserPlugin && typeof BrowserPlugin.open === 'function') {
            await BrowserPlugin.open({ url: authUrl, toolbarColor: '#0b0e0d' });
          } else {
            window.open(authUrl, '_system');
          }
        } catch (err) {
          if (!settled) {
            settled = true;
            await cleanup();
            reject(err);
          }
        }
      });
    }

    throw new Error('非原生環境請直接使用網頁版 Google Identity Services');
  }

  function canUseNativeCamera() {
    const p = getPlatform();
    if (p !== 'android' && p !== 'ios') return false;
    const cap = getCapacitorObj();
    return Boolean(cap && cap.Plugins && cap.Plugins.Camera && typeof cap.Plugins.Camera.getPhoto === 'function');
  }

  async function captureNativePhoto() {
    if (!canUseNativeCamera()) return null;
    const CameraPlugin = getCapacitorObj().Plugins.Camera;
    const photo = await CameraPlugin.getPhoto({
      quality: 82,
      width: 1280,
      height: 1280,
      correctOrientation: true,
      allowEditing: false,
      resultType: 'base64',
      source: 'CAMERA'
    });
    if (!photo || !photo.base64String) return null;

    const binStr = atob(photo.base64String);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const ext = (photo.format || 'jpeg').toLowerCase();
    const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
    const file = new File([bytes], `Photo_${stamp}.${ext === 'png' ? 'png' : 'jpg'}`, {
      type: mime,
      lastModified: Date.now()
    });
    file._is720p = true;
    return file;
  }

  function markPlatformRootClass() {
    try {
      if (typeof document !== 'undefined' && document.documentElement && getPlatform() === 'android') {
        document.documentElement.classList.add('vin-native-android');
      }
    } catch (e) {}
  }

  async function initNativeUI() {
    markPlatformRootClass();
    const p = getPlatform();
    if (p === 'android' || p === 'ios') {
      const Plugins = (getCapacitorObj() && getCapacitorObj().Plugins) || {};
      try {
        if (Plugins.StatusBar) {
          if (typeof Plugins.StatusBar.setOverlaysWebView === 'function') {
            await Plugins.StatusBar.setOverlaysWebView({ overlay: false });
          }
          await Plugins.StatusBar.setBackgroundColor({ color: '#0b0e0d' });
          await Plugins.StatusBar.setStyle({ style: 'DARK' });
        }
      } catch (e) {}
      try {
        if (Plugins.SplashScreen && typeof Plugins.SplashScreen.hide === 'function') {
          await Plugins.SplashScreen.hide();
        }
      } catch (e) {}
    }
  }

  markPlatformRootClass();

  function getTauriEventListen() {
    if (typeof window === 'undefined') return null;
    if (window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === 'function') {
      return window.__TAURI__.event.listen;
    }
    return null;
  }

  function isDesktopAiSupported() {
    return getPlatform() === 'windows';
  }

  function requireTauriInvoke() {
    const invoke = getTauriInvoke();
    if (!invoke) {
      throw new Error('Windows Tauri 原生橋接尚未就緒');
    }
    return invoke;
  }

  async function checkAgyEnvironment() {
    return await requireTauriInvoke()('check_agy_environment');
  }

  async function listAgyModels() {
    return await requireTauriInvoke()('list_agy_models');
  }

  async function getAgyUsage() {
    return await requireTauriInvoke()('get_agy_usage');
  }

  async function openAgyLoginTerminal() {
    return await requireTauriInvoke()('open_agy_login_terminal');
  }

  async function runAgyPrompt(request) {
    return await requireTauriInvoke()('run_agy_prompt', { request });
  }

  async function cancelAgyRun(runId) {
    return await requireTauriInvoke()('cancel_agy_run', { runId });
  }

  async function resolveAgyMcpCall(callId, payload) {
    return await requireTauriInvoke()('resolve_agy_mcp_call', { callId, payload });
  }

  async function getAgyMcpStatus() {
    return await requireTauriInvoke()('get_agy_mcp_status');
  }

  async function stageAgyTempFile(fileName, base64Data) {
    return await requireTauriInvoke()('stage_agy_temp_file', { fileName, base64Data });
  }

  async function cleanupAgyTempFiles(paths) {
    return await requireTauriInvoke()('cleanup_agy_temp_files', { paths });
  }

  async function openLocalPath(path, allowedDirs) {
    return await requireTauriInvoke()('open_local_path', { path, allowedDirs });
  }

  async function revealInExplorer(path, allowedDirs) {
    return await requireTauriInvoke()('reveal_in_explorer', { path, allowedDirs });
  }

  async function readLocalFileForArchive(path, allowedDirs) {
    return await requireTauriInvoke()('read_local_file_for_archive', { path, allowedDirs });
  }

  async function onAgyStream(callback) {
    const listen = getTauriEventListen();
    if (!listen) return () => {};
    const unlisten = await listen('vin_agy_stream', (event) => {
      if (typeof callback === 'function') callback(event && event.payload ? event.payload : event);
    });
    return typeof unlisten === 'function' ? unlisten : () => {};
  }

  async function onAgyMcpRequest(callback) {
    const listen = getTauriEventListen();
    if (!listen) return () => {};
    const unlisten = await listen('vin_agy_mcp_request', (event) => {
      if (typeof callback === 'function') callback(event && event.payload ? event.payload : event);
    });
    return typeof unlisten === 'function' ? unlisten : () => {};
  }

  window.VINNativeBridge = {
    getPlatform,
    isNative,
    isDesktopAiSupported,
    getDeviceLabel,
    requestGoogleAccessToken,
    getNativeOAuthStatus,
    startNativeGoogleOAuth,
    refreshNativeGoogleOAuth,
    clearNativeGoogleOAuth,
    syncNativeAccessToken,
    enqueueNativeBackgroundSync,
    flushNativeBackgroundSync,
    consumeNativeBackgroundSyncResults,
    getNativeBackgroundSyncStatus,
    notifyWindowCloseFlushReady,
    onNativeWindowBlur,
    onNativeWindowClosing,
    onNativeAppBackground,
    onNativeAppResume,
    submitManualOAuthCallback,
    parseOAuthCallbackUrl,
    canUseNativeCamera,
    captureNativePhoto,
    initNativeUI,
    checkAgyEnvironment,
    listAgyModels,
    getAgyUsage,
    openAgyLoginTerminal,
    runAgyPrompt,
    cancelAgyRun,
    resolveAgyMcpCall,
    getAgyMcpStatus,
    stageAgyTempFile,
    cleanupAgyTempFiles,
    openLocalPath,
    revealInExplorer,
    readLocalFileForArchive,
    onAgyStream,
    onAgyMcpRequest,
    oauthBridgeBaseUrl: DEFAULT_BRIDGE_URL
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
      initNativeUI();
    });
  }
})();
