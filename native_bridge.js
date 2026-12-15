/**
 * VIN NOTE 原生跨平台橋接層 (Web / Android Capacitor / Windows Tauri)
 * 職責：
 * 1. 偵測目前執行環境 (web / android / windows)
 * 2. 提供系統瀏覽器安全 Google OAuth 橋接（避免 WebView 被 Google 封鎖）
 * 3. 提供 Android 原生 720P 相機拍攝轉 File 物件與狀態列沉浸式設定
 */
(function () {
  const DEFAULT_BRIDGE_URL = 'https://vincent30511.github.io/my-notes/oauth_bridge.html';
  const ANDROID_OAUTH_RETURN_URL = 'vinnote://oauth-callback';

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

  function parseOAuthCallbackUrl(urlStr) {
    try {
      const hashIdx = urlStr.indexOf('#');
      const queryIdx = urlStr.indexOf('?');
      const fragment = hashIdx !== -1
        ? urlStr.slice(hashIdx + 1)
        : (queryIdx !== -1 ? urlStr.slice(queryIdx + 1) : '');
      const sp = new URLSearchParams(fragment);
      return {
        access_token: sp.get('access_token') || '',
        expires_in: parseInt(sp.get('expires_in') || '3600', 10) || 3600,
        state: sp.get('state') || '',
        error: sp.get('error') || ''
      };
    } catch (e) {
      return { access_token: '', expires_in: 3600, state: '', error: 'parse_error' };
    }
  }

  async function requestGoogleAccessToken(options = {}) {
    const platform = getPlatform();
    const clientId = options.clientId || '582047821145-ekcolq9q6at8p1r5308ia2jer44a7g1a.apps.googleusercontent.com';
    const hint = options.hint || 'vincent30511@gmail.com';
    const promptMode = options.prompt || 'select_account';
    const bridgeUrl = getOAuthBridgeBaseUrl();
    const nonce = generateNonce();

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

      const authUrl = `${bridgeUrl}?return_to=${encodeURIComponent(ANDROID_OAUTH_RETURN_URL)}&state=${encodeURIComponent(nonce)}&client_id=${encodeURIComponent(clientId)}&hint=${encodeURIComponent(hint)}&prompt=${encodeURIComponent(promptMode)}`;

      return await new Promise(async (resolve, reject) => {
        let settled = false;
        let listenerHandle = null;

        const cleanup = async () => {
          clearTimeout(timeoutId);
          if (listenerHandle && typeof listenerHandle.remove === 'function') {
            try { await listenerHandle.remove(); } catch (e) {}
          }
          if (BrowserPlugin && typeof BrowserPlugin.close === 'function') {
            try { await BrowserPlugin.close(); } catch (e) {}
          }
        };

        const timeoutId = setTimeout(async () => {
          if (settled) return;
          settled = true;
          await cleanup();
          reject(new Error('Google 登入逾時，請重新點擊登入'));
        }, 180000);

        try {
          listenerHandle = await AppPlugin.addListener('appUrlOpen', async (event) => {
            if (settled) return;
            const incomingUrl = (event && event.url) ? String(event.url) : '';
            if (!incomingUrl.startsWith(ANDROID_OAUTH_RETURN_URL)) return;

            const parsed = parseOAuthCallbackUrl(incomingUrl);
            if (parsed.state && parsed.state !== nonce) return;

            settled = true;
            await cleanup();

            if (parsed.error) {
              reject(new Error(parsed.error));
            } else if (parsed.access_token) {
              resolve({
                access_token: parsed.access_token,
                expires_in: parsed.expires_in
              });
            } else {
              reject(new Error('Google 授權未回傳憑證'));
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

  window.VINNativeBridge = {
    getPlatform,
    isNative,
    getDeviceLabel,
    requestGoogleAccessToken,
    canUseNativeCamera,
    captureNativePhoto,
    initNativeUI,
    oauthBridgeBaseUrl: DEFAULT_BRIDGE_URL
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
      initNativeUI();
    });
  }
})();
