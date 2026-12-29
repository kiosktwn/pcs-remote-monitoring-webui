// Copyright (c) Microsoft. All rights reserved.

// Cognito Hosted UI OpenID Connect authorization-code + PKCE (S256) support.
// The webui talks directly to Cognito's public endpoints; no client secret is
// stored or used in the browser.

export const AUTH_STORAGE_KEYS = {
  accessToken: 'rms-portal-auth.access_token',
  idToken: 'rms-portal-auth.id_token',
  refreshToken: 'rms-portal-auth.refresh_token',
  expiresAt: 'rms-portal-auth.expires_at',
  tokenType: 'rms-portal-auth.token_type',
  scope: 'rms-portal-auth.scope',
  pkceVerifier: 'rms-portal-auth.pkce_verifier',
  state: 'rms-portal-auth.state',
  nonce: 'rms-portal-auth.nonce',
  returnTo: 'rms-portal-auth.return_to'
};

const LOCAL_STORAGE_KEYS = [
  AUTH_STORAGE_KEYS.accessToken,
  AUTH_STORAGE_KEYS.idToken,
  AUTH_STORAGE_KEYS.refreshToken,
  AUTH_STORAGE_KEYS.expiresAt,
  AUTH_STORAGE_KEYS.tokenType,
  AUTH_STORAGE_KEYS.scope
];

const SESSION_STORAGE_KEYS = [
  AUTH_STORAGE_KEYS.pkceVerifier,
  AUTH_STORAGE_KEYS.state,
  AUTH_STORAGE_KEYS.nonce,
  AUTH_STORAGE_KEYS.returnTo
];

const AUTH_SCOPES = 'openid email profile';
const EXPIRY_SKEW_MS = 60 * 1000;
const DEFAULT_TOKEN_LIFETIME_MS = 60 * 60 * 1000;
const MAX_ERROR_LENGTH = 300;

function createMemoryStorage() {
  const data = {};
  return {
    getItem: key => (Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: key => { delete data[key]; }
  };
}

function getActiveWindow() {
  if (AuthService._window) return AuthService._window;
  return typeof window !== 'undefined' ? window : {};
}

function getDeploymentConfig() {
  if (typeof global !== 'undefined' && typeof global.DeploymentConfig !== 'undefined') {
    return global.DeploymentConfig;
  }
  const win = getActiveWindow();
  if (win && typeof win.DeploymentConfig !== 'undefined') {
    return win.DeploymentConfig;
  }
  return undefined;
}

function resolveCrypto(cryptoImpl) {
  if (cryptoImpl) return cryptoImpl;
  const win = getActiveWindow();
  if (win && win.crypto) return win.crypto;
  if (typeof crypto !== 'undefined') return crypto;
  return null;
}

function getOrigin(win) {
  const location = win && win.location;
  if (!location) return '';
  if (location.origin) return location.origin;
  if (location.protocol && location.host) return `${location.protocol}//${location.host}`;
  return '';
}

function normalizeHostedUiBase(hostedUiDomain, region) {
  let domain = String(hostedUiDomain || '').trim().replace(/\/+$/, '');
  if (!domain) return '';
  if (/^https?:\/\//i.test(domain)) return domain;
  if (domain.indexOf('.auth.') !== -1 || domain.indexOf('.amazoncognito.com') !== -1) {
    return `https://${domain}`;
  }
  return `https://${domain}.auth.${region}.amazoncognito.com`;
}

function resolveUri(value, origin, fallbackPath) {
  const uri = String(value || '').trim();
  if (!uri) return fallbackPath ? `${origin}${fallbackPath}` : '';
  if (/^https?:\/\//i.test(uri)) return uri;
  if (uri.charAt(0) === '/') return `${origin}${uri}`;
  return `${origin}/${uri}`;
}

function getPathnameFromUrl(url) {
  const value = String(url || '');
  const match = value.match(/^[a-z][a-z0-9+.-]*:\/\/[^/]+(\/[^?#]*)?/i);
  if (match) return match[1] || '/';
  const path = value.split(/[?#]/)[0];
  return path || '/';
}

function isSafeReturnPath(path, callbackPath) {
  if (!path || typeof path !== 'string') return false;
  if (path.charAt(0) !== '/' || path.charAt(1) === '/' || path.indexOf('\\') !== -1) return false;
  const pathname = path.split(/[?#]/)[0];
  if (callbackPath && callbackPath !== '/' && pathname === callbackPath) return false;
  return true;
}

function navigate(win, url) {
  if (!win || !win.location) return;
  if (typeof win.location.assign === 'function') {
    win.location.assign(url);
    return;
  }
  win.location.href = url;
}

function base64Encode(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : undefined;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : undefined;
    const triplet = (b0 << 16) | ((b1 || 0) << 8) | (b2 || 0);
    output += alphabet[(triplet >> 18) & 63];
    output += alphabet[(triplet >> 12) & 63];
    output += b1 === undefined ? '=' : alphabet[(triplet >> 6) & 63];
    output += b2 === undefined ? '=' : alphabet[triplet & 63];
  }
  return output;
}

function base64Decode(value) {
  if (typeof atob === 'function') return atob(value);
  const win = getActiveWindow();
  if (win && typeof win.atob === 'function') return win.atob(value);
  if (typeof Buffer !== 'undefined') return Buffer.from(value, 'base64').toString('binary');
  throw new Error('Base64 decoding is unavailable.');
}

export function base64UrlEncode(value) {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  return base64Encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function parseQueryString(search) {
  const result = {};
  if (!search) return result;
  const query = search.charAt(0) === '?' ? search.substring(1) : String(search);
  if (!query) return result;
  query.split('&').forEach(pair => {
    if (!pair) return;
    const index = pair.indexOf('=');
    const rawKey = index === -1 ? pair : pair.substring(0, index);
    const rawValue = index === -1 ? '' : pair.substring(index + 1);
    const decode = value => {
      try { return decodeURIComponent(value.replace(/\+/g, ' ')); }
      catch (error) { return value; }
    };
    result[decode(rawKey)] = decode(rawValue);
  });
  return result;
}

export function decodeJwtPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length < 2 || !parts[1]) return null;
  let payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  while (payload.length % 4 !== 0) payload += '=';
  try {
    const binary = base64Decode(payload);
    const percentEncoded = binary.split('').map(character =>
      `%${(`00${character.charCodeAt(0).toString(16)}`).slice(-2)}`
    ).join('');
    return JSON.parse(decodeURIComponent(percentEncoded));
  } catch (error) {
    try { return JSON.parse(base64Decode(payload)); }
    catch (ignored) { return null; }
  }
}

export function mapUserFromClaims(claims) {
  if (!claims || typeof claims !== 'object') return null;
  const givenName = claims.given_name ? String(claims.given_name) : '';
  const familyName = claims.family_name ? String(claims.family_name) : '';
  let name = `${givenName} ${familyName}`.trim();
  if (!name) {
    name = claims.name || claims['cognito:username'] || claims.preferred_username ||
      claims.username || claims.email || claims.sub || 'Unknown user';
  }
  return {
    Id: claims.sub || claims.oid || claims['cognito:username'] || claims.username || '',
    Name: String(name),
    Email: claims.email ? String(claims.email) : ''
  };
}

export function createCodeChallenge(verifier, cryptoImpl) {
  const cryptoObj = resolveCrypto(cryptoImpl);
  if (!cryptoObj || !cryptoObj.subtle || typeof cryptoObj.subtle.digest !== 'function') {
    return Promise.reject(new Error(
      'Cognito PKCE authentication requires the Web Crypto API (use HTTPS or localhost).'
    ));
  }
  const bytes = new Uint8Array(verifier.length);
  for (let i = 0; i < verifier.length; i++) {
    bytes[i] = verifier.charCodeAt(i) & 0xff;
  }
  return Promise.resolve(cryptoObj.subtle.digest('SHA-256', bytes.buffer))
    .then(digest => base64UrlEncode(digest));
}

function randomString(byteLength, cryptoImpl) {
  const cryptoObj = resolveCrypto(cryptoImpl);
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Cognito authentication requires a browser with Web Crypto random number support.');
  }
  const bytes = new Uint8Array(byteLength);
  cryptoObj.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export function buildAuthorizationUrl(config, request) {
  const base = config.hostedUiBaseUrl ||
    normalizeHostedUiBase(config.hostedUiDomain, config.region);
  const query = [
    'response_type=code',
    `client_id=${encodeURIComponent(config.clientId)}`,
    `redirect_uri=${encodeURIComponent(request.redirectUri || config.redirectUri)}`,
    `scope=${encodeURIComponent(request.scope || AUTH_SCOPES)}`,
    `state=${encodeURIComponent(request.state)}`,
    `nonce=${encodeURIComponent(request.nonce)}`,
    `code_challenge=${encodeURIComponent(request.codeChallenge)}`,
    'code_challenge_method=S256'
  ].join('&');
  return `${base}/oauth2/authorize?${query}`;
}

export function buildLogoutUrl(config) {
  const base = config.hostedUiBaseUrl ||
    normalizeHostedUiBase(config.hostedUiDomain, config.region);
  const query = [
    `client_id=${encodeURIComponent(config.clientId)}`,
    `logout_uri=${encodeURIComponent(config.logoutUri)}`
  ].join('&');
  return `${base}/logout?${query}`;
}

function decodeTokenExpiry(token) {
  const claims = decodeJwtPayload(token);
  if (!claims || claims.exp === undefined || claims.exp === null) return 0;
  const expiresAt = Number(claims.exp) * 1000;
  return isNaN(expiresAt) ? 0 : expiresAt;
}

function errorMessage(error, fallback) {
  const message = error && error.message ? String(error.message) : fallback;
  return message.length > MAX_ERROR_LENGTH ? `${message.slice(0, MAX_ERROR_LENGTH)}...` : message;
}

export class AuthService {

  static authEnabled = false;
  static config = null;
  static initialized = false;
  static loginPromise = null;
  static refreshPromise = null;
  static sessionVersion = 0;
  static _window = null;
  static _memoryLocal = null;
  static _memorySession = null;

  static initialize() {
    const deployment = getDeploymentConfig();
    if (typeof deployment === 'undefined' || deployment === null) {
      throw new Error('The global configuration is missing. Verify the content of webui-config.js.');
    }

    AuthService.authEnabled = deployment.authEnabled === true;
    AuthService.initialized = true;

    if (!AuthService.authEnabled) {
      AuthService.config = null;
      console.warn('Auth is disabled! (see webui-config.js)');
      return;
    }

    if (deployment.authType && deployment.authType !== 'cognito') {
      throw new Error(`Unknown auth type: ${deployment.authType}`);
    }

    const cognito = deployment.cognito;
    if (!cognito || typeof cognito !== 'object') {
      throw new Error('The Cognito auth configuration is missing. Verify webui-config.js.');
    }

    const missing = ['region', 'userPoolId', 'clientId', 'hostedUiDomain']
      .filter(key => !cognito[key]);
    if (missing.length > 0) {
      throw new Error(`The Cognito auth configuration is missing: ${missing.join(', ')}.`);
    }

    const win = getActiveWindow();
    const origin = getOrigin(win);
    const redirectUri = resolveUri(cognito.redirectUri, origin, '/callback');
    const logoutUri = resolveUri(cognito.logoutUri, origin, '/');
    const issuer = cognito.issuer ||
      `https://cognito-idp.${cognito.region}.amazonaws.com/${cognito.userPoolId}`;

    if (!redirectUri || !logoutUri) {
      throw new Error('The Cognito redirectUri/logoutUri configuration is invalid. Verify webui-config.js.');
    }

    AuthService.config = {
      region: String(cognito.region),
      userPoolId: String(cognito.userPoolId),
      clientId: String(cognito.clientId),
      hostedUiDomain: String(cognito.hostedUiDomain),
      hostedUiBaseUrl: normalizeHostedUiBase(cognito.hostedUiDomain, cognito.region),
      redirectUri,
      logoutUri,
      issuer: String(issuer),
      apiBaseUrl: cognito.apiBaseUrl ? String(cognito.apiBaseUrl).replace(/\/+$/, '') : ''
    };
  }

  static isDisabled() {
    return AuthService.authEnabled !== true;
  }

  static isEnabled() {
    return !AuthService.isDisabled();
  }

  static _getStorage(kind) {
    const win = getActiveWindow();
    try {
      const store = kind === 'session' ? win.sessionStorage : win.localStorage;
      if (store) return store;
    } catch (error) {
      // Fall through to in-memory storage if browser storage is unavailable.
    }
    if (kind === 'session') {
      if (!AuthService._memorySession) AuthService._memorySession = createMemoryStorage();
      return AuthService._memorySession;
    }
    if (!AuthService._memoryLocal) AuthService._memoryLocal = createMemoryStorage();
    return AuthService._memoryLocal;
  }

  static _readStorage(kind, key) {
    try {
      return AuthService._getStorage(kind).getItem(key);
    } catch (error) {
      return null;
    }
  }

  static _writeStorage(kind, key, value) {
    try {
      AuthService._getStorage(kind).setItem(key, String(value));
    } catch (error) {
      // Storage failures should not expose tokens or crash the app.
    }
  }

  static _removeStorage(kind, key) {
    try {
      AuthService._getStorage(kind).removeItem(key);
    } catch (error) {
      // Ignore storage errors.
    }
  }

  static clearTokens() {
    AuthService.sessionVersion += 1;
    LOCAL_STORAGE_KEYS.forEach(key => AuthService._removeStorage('local', key));
  }

  static clearRequestState() {
    SESSION_STORAGE_KEYS.forEach(key => AuthService._removeStorage('session', key));
  }

  static _resetForTests() {
    AuthService.authEnabled = false;
    AuthService.config = null;
    AuthService.initialized = false;
    AuthService.loginPromise = null;
    AuthService.refreshPromise = null;
    AuthService.sessionVersion = 0;
    AuthService._window = null;
    AuthService._memoryLocal = null;
    AuthService._memorySession = null;
  }

  static _isCallbackLocation() {
    if (!AuthService.config) return false;
    const win = getActiveWindow();
    const location = win && win.location;
    if (!location) return false;
    const currentPath = location.pathname || '/';
    const callbackPath = getPathnameFromUrl(AuthService.config.redirectUri);
    if (currentPath !== callbackPath) return false;
    if (callbackPath === '/' || callbackPath === '') {
      const params = parseQueryString(location.search);
      return params.code !== undefined || params.error !== undefined || params.state !== undefined;
    }
    return true;
  }

  static _getIdTokenState() {
    const token = AuthService._readStorage('local', AUTH_STORAGE_KEYS.idToken);
    if (!token) return { token: null, expiresAt: 0 };
    // API Gateway and the Lambdas validate the Cognito ID token, so its own
    // expiry claim is authoritative for API authorization.
    return { token, expiresAt: decodeTokenExpiry(token) };
  }

  static _hasRefreshToken() {
    return !!AuthService._readStorage('local', AUTH_STORAGE_KEYS.refreshToken);
  }

  static _prepareSession() {
    if (AuthService._isCallbackLocation()) {
      return AuthService.handleAuthCallback().then(() => true);
    }

    const now = Date.now();
    const tokenState = AuthService._getIdTokenState();
    if (tokenState.token && tokenState.expiresAt > now) {
      if (tokenState.expiresAt - now <= EXPIRY_SKEW_MS && AuthService._hasRefreshToken()) {
        AuthService.refreshTokens(false).catch(() => {});
      }
      return Promise.resolve(true);
    }

    if (AuthService._hasRefreshToken()) {
      return AuthService.getIdTokenAsync()
        .then(token => token === 'client-auth-disabled' || !!token);
    }

    return AuthService.login().then(() => false);
  }

  static onLoad(successCallback) {
    try {
      AuthService.initialize();
    } catch (error) {
      AuthService.handleAuthError(error);
      return Promise.resolve();
    }

    if (AuthService.isDisabled()) {
      if (successCallback) successCallback();
      return Promise.resolve();
    }

    return AuthService._prepareSession().then(authenticated => {
      if (authenticated) {
        if (successCallback) successCallback();
      }
    }, error => {
      AuthService.loginPromise = null;
      AuthService.handleAuthError(error);
    });
  }

  static login() {
    if (AuthService.loginPromise) return AuthService.loginPromise;
    if (!AuthService.config) {
      try {
        AuthService.initialize();
      } catch (error) {
        return Promise.reject(error);
      }
    }
    if (AuthService.isDisabled()) return Promise.resolve();

    const win = getActiveWindow();
    let state;
    let nonce;
    let verifier;
    try {
      state = randomString(16, win && win.crypto);
      nonce = randomString(16, win && win.crypto);
      verifier = randomString(32, win && win.crypto);
    } catch (error) {
      return Promise.reject(error);
    }

    const returnTo = AuthService._getReturnTo();
    AuthService._writeStorage('session', AUTH_STORAGE_KEYS.state, state);
    AuthService._writeStorage('session', AUTH_STORAGE_KEYS.nonce, nonce);
    AuthService._writeStorage('session', AUTH_STORAGE_KEYS.pkceVerifier, verifier);
    AuthService._writeStorage('session', AUTH_STORAGE_KEYS.returnTo, returnTo);

    const promise = createCodeChallenge(verifier, win && win.crypto)
      .then(codeChallenge => {
        const authorizeUrl = buildAuthorizationUrl(AuthService.config, {
          state,
          nonce,
          codeChallenge,
          redirectUri: AuthService.config.redirectUri
        });
        navigate(win, authorizeUrl);
      });

    AuthService.loginPromise = promise;
    promise.catch(() => {
      if (AuthService.loginPromise === promise) AuthService.loginPromise = null;
      AuthService.clearRequestState();
    });
    return promise;
  }

  static _getReturnTo() {
    const win = getActiveWindow();
    const location = win && win.location;
    if (!location) return '/';
    const pathname = location.pathname || '/';
    const callbackPath = AuthService.config
      ? getPathnameFromUrl(AuthService.config.redirectUri)
      : '/callback';
    if (AuthService._isCallbackLocation()) return '/';
    if (pathname === callbackPath && callbackPath !== '/') return '/';
    const candidate = `${pathname}${location.search || ''}`;
    return isSafeReturnPath(candidate, callbackPath) ? candidate : '/';
  }

  static _consumeReturnTo() {
    const saved = AuthService._readStorage('session', AUTH_STORAGE_KEYS.returnTo);
    AuthService._removeStorage('session', AUTH_STORAGE_KEYS.returnTo);
    const callbackPath = AuthService.config
      ? getPathnameFromUrl(AuthService.config.redirectUri)
      : '/callback';
    return isSafeReturnPath(saved, callbackPath) ? saved : '/';
  }

  static _replaceLocation(path) {
    const win = getActiveWindow();
    if (!win) return;
    if (win.history && typeof win.history.replaceState === 'function') {
      try {
        win.history.replaceState(null, '', path);
        return;
      } catch (error) {
        // Fall back to location.replace below.
      }
    }
    if (win.location && typeof win.location.replace === 'function') {
      try { win.location.replace(path); } catch (error) { /* ignore */ }
    }
  }

  static _stripAuthQuery() {
    AuthService._replaceLocation('/');
  }

  static _requestTokens(params) {
    const win = getActiveWindow();
    const fetchImpl = win.fetch || (typeof fetch !== 'undefined' ? fetch : null);
    if (!fetchImpl) {
      return Promise.reject(new Error('Cognito token exchange requires the browser fetch API.'));
    }
    const body = Object.keys(params)
      .filter(key => params[key] !== undefined && params[key] !== null)
      .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
      .join('&');
    const tokenUrl = `${AuthService.config.hostedUiBaseUrl}/oauth2/token`;

    return Promise.resolve(fetchImpl.call(win, tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body
    })).then(response => {
      if (!response) throw new Error('Authentication token request failed.');
      if (response.ok === false) {
        const status = response.status ? ` (HTTP ${response.status})` : '';
        if (typeof response.json === 'function') {
          return Promise.resolve(response.json()).then(
            data => {
              const detail = data && (data.error_description || data.error);
              throw new Error(`Authentication token request failed${status}${detail ? `: ${String(detail).slice(0, 200)}` : ''}.`);
            },
            () => { throw new Error(`Authentication token request failed${status}.`); }
          );
        }
        throw new Error(`Authentication token request failed${status}.`);
      }
      if (typeof response.json === 'function') return response.json();
      return response;
    });
  }

  static _validateIdToken(token, options = {}) {
    if (!token || typeof token !== 'string') {
      throw new Error('The authentication token response did not include an ID token.');
    }
    const claims = decodeJwtPayload(token);
    if (!claims || typeof claims !== 'object' || Array.isArray(claims)) {
      throw new Error('The authentication token response included an invalid ID token.');
    }
    if (claims.token_use !== 'id') {
      throw new Error('The authentication token response included an unexpected token type.');
    }
    if (typeof claims.sub !== 'string' || !claims.sub) {
      throw new Error('The authentication ID token is missing the required subject claim.');
    }
    if (typeof claims.iss !== 'string' || !AuthService.config ||
      claims.iss !== AuthService.config.issuer) {
      throw new Error('Authentication token issuer mismatch.');
    }
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!AuthService.config || audiences.indexOf(AuthService.config.clientId) === -1) {
      throw new Error('Authentication token audience mismatch.');
    }
    const expiresAt = Number(claims.exp);
    if (claims.exp === undefined || claims.exp === null || !isFinite(expiresAt) ||
      expiresAt <= 0) {
      throw new Error('The authentication ID token is missing a valid expiry claim.');
    }
    if (expiresAt * 1000 <= Date.now()) {
      throw new Error('Authentication token has expired.');
    }
    if (options.expectedNonce !== undefined && options.expectedNonce !== null) {
      if (typeof claims.nonce !== 'string' || claims.nonce !== options.expectedNonce) {
        throw new Error('Authentication nonce mismatch. Please sign in again.');
      }
    }
    return claims;
  }

  static _validateTokenResponse(data, expectedNonce) {
    if (!data || typeof data !== 'object') {
      throw new Error('The authentication token response was empty.');
    }
    if (!data.id_token) {
      throw new Error('The authentication token response did not include an ID token.');
    }
    if (!data.access_token) {
      throw new Error('The authentication token response did not include an access token.');
    }
    AuthService._validateIdToken(data.id_token, { expectedNonce });

    const accessClaims = decodeJwtPayload(data.access_token);
    if (accessClaims) {
      if (accessClaims.token_use && accessClaims.token_use !== 'access') {
        throw new Error('The authentication token response included an unexpected token type.');
      }
      if (accessClaims.client_id && accessClaims.client_id !== AuthService.config.clientId) {
        throw new Error('Authentication token audience mismatch.');
      }
      if (accessClaims.iss && accessClaims.iss !== AuthService.config.issuer) {
        throw new Error('Authentication token issuer mismatch.');
      }
      if (accessClaims.exp !== undefined && Number(accessClaims.exp) * 1000 <= Date.now()) {
        throw new Error('Authentication token has expired.');
      }
    }
  }

  static _storeTokenResponse(data, preserveRefresh) {
    if (!data || !data.id_token || !data.access_token) {
      throw new Error('The authentication token response is missing required tokens.');
    }
    const idToken = String(data.id_token);
    const accessToken = String(data.access_token);
    // Expiry is driven by the ID token because that is the token used to call
    // the API; fall back to expires_in only if the ID token has no exp claim.
    let expiresAt = decodeTokenExpiry(idToken);
    if (!expiresAt && data.expires_in !== undefined && data.expires_in !== null) {
      const seconds = Number(data.expires_in);
      if (!isNaN(seconds) && seconds > 0) expiresAt = Date.now() + seconds * 1000;
    }
    if (!expiresAt) expiresAt = Date.now() + DEFAULT_TOKEN_LIFETIME_MS;

    AuthService._writeStorage('local', AUTH_STORAGE_KEYS.accessToken, accessToken);
    AuthService._writeStorage('local', AUTH_STORAGE_KEYS.idToken, idToken);
    AuthService._writeStorage('local', AUTH_STORAGE_KEYS.expiresAt, expiresAt);

    if (data.refresh_token) {
      AuthService._writeStorage('local', AUTH_STORAGE_KEYS.refreshToken, String(data.refresh_token));
    } else if (!preserveRefresh) {
      AuthService._removeStorage('local', AUTH_STORAGE_KEYS.refreshToken);
    }

    if (data.token_type) {
      AuthService._writeStorage('local', AUTH_STORAGE_KEYS.tokenType, String(data.token_type));
    }
    if (data.scope) {
      AuthService._writeStorage('local', AUTH_STORAGE_KEYS.scope, String(data.scope));
    }
  }

  static handleAuthCallback() {
    const win = getActiveWindow();
    const params = parseQueryString(win && win.location ? win.location.search : '');

    if (params.error) {
      AuthService.clearRequestState();
      AuthService._stripAuthQuery();
      const error = String(params.error).slice(0, 100);
      const description = params.error_description
        ? `: ${String(params.error_description).slice(0, 200)}`
        : '';
      return Promise.reject(new Error(`Authentication Error: ${error}${description}`));
    }

    const expectedState = AuthService._readStorage('session', AUTH_STORAGE_KEYS.state);
    const verifier = AuthService._readStorage('session', AUTH_STORAGE_KEYS.pkceVerifier);
    const expectedNonce = AuthService._readStorage('session', AUTH_STORAGE_KEYS.nonce);

    if (!params.code) {
      AuthService.clearRequestState();
      AuthService._stripAuthQuery();
      return Promise.reject(new Error('Authentication callback is missing an authorization code.'));
    }
    if (!expectedState || !params.state || params.state !== expectedState) {
      AuthService.clearRequestState();
      AuthService._stripAuthQuery();
      return Promise.reject(new Error('Authentication state mismatch. Please sign in again.'));
    }
    if (!verifier) {
      AuthService.clearRequestState();
      AuthService._stripAuthQuery();
      return Promise.reject(new Error('Authentication session expired. Please sign in again.'));
    }
    if (!expectedNonce) {
      AuthService.clearRequestState();
      AuthService._stripAuthQuery();
      return Promise.reject(new Error('Authentication session expired. Please sign in again.'));
    }

    return AuthService._requestTokens({
      grant_type: 'authorization_code',
      client_id: AuthService.config.clientId,
      code: params.code,
      redirect_uri: AuthService.config.redirectUri,
      code_verifier: verifier
    }).then(data => {
      AuthService._validateTokenResponse(data, expectedNonce);
      AuthService._storeTokenResponse(data, false);
      const returnTo = AuthService._consumeReturnTo();
      AuthService.clearRequestState();
      AuthService._replaceLocation(returnTo || '/');
      return data;
    }).catch(error => {
      AuthService.clearTokens();
      AuthService.clearRequestState();
      AuthService._stripAuthQuery();
      throw error;
    });
  }

  static refreshTokens(clearOnFailure = true) {
    if (AuthService.refreshPromise) return AuthService.refreshPromise;
    const refreshToken = AuthService._readStorage('local', AUTH_STORAGE_KEYS.refreshToken);
    if (!refreshToken) {
      return Promise.reject(new Error('No refresh token is available.'));
    }
    if (!AuthService.config) {
      return Promise.reject(new Error('Authentication is not initialized.'));
    }

    const version = AuthService.sessionVersion;
    const promise = AuthService._requestTokens({
      grant_type: 'refresh_token',
      client_id: AuthService.config.clientId,
      refresh_token: refreshToken
    }).then(data => {
      if (version !== AuthService.sessionVersion) {
        throw new Error('Authentication session changed during token refresh.');
      }
      // A refresh response must contain a fresh, valid ID token; otherwise
      // fail closed instead of continuing with an expired or rejected token.
      AuthService._validateTokenResponse(data, null);
      AuthService._storeTokenResponse(data, true);
      return String(data.id_token);
    }).catch(error => {
      if (clearOnFailure) {
        AuthService.clearTokens();
      }
      throw error;
    });

    AuthService.refreshPromise = promise;
    promise.then(() => {
      if (AuthService.refreshPromise === promise) AuthService.refreshPromise = null;
    }, () => {
      if (AuthService.refreshPromise === promise) AuthService.refreshPromise = null;
    });
    return promise;
  }

  static refreshAccessToken(clearOnFailure = true) {
    return AuthService.refreshTokens(clearOnFailure);
  }

  static getIdTokenAsync() {
    if (AuthService.isDisabled()) return Promise.resolve('client-auth-disabled');

    const tokenState = AuthService._getIdTokenState();
    const now = Date.now();
    if (tokenState.token && tokenState.expiresAt - now > EXPIRY_SKEW_MS) {
      return Promise.resolve(tokenState.token);
    }

    if (AuthService._hasRefreshToken()) {
      return AuthService.refreshTokens(true)
        .then(token => token)
        .catch(() => {
          AuthService.redirectToLogin();
          return null;
        });
    }

    if (tokenState.token && tokenState.expiresAt > now) {
      return Promise.resolve(tokenState.token);
    }

    AuthService.redirectToLogin();
    return Promise.resolve(null);
  }

  static getAccessTokenAsync() {
    // Deprecated name kept for compatibility: the API uses the ID token.
    return AuthService.getIdTokenAsync();
  }

  static getIdToken(callback) {
    if (AuthService.isDisabled()) {
      if (callback) callback('client-auth-disabled');
      return;
    }

    const tokenState = AuthService._getIdTokenState();
    const now = Date.now();
    if (tokenState.token && tokenState.expiresAt - now > EXPIRY_SKEW_MS) {
      if (callback) callback(tokenState.token);
      return;
    }

    if (!AuthService._hasRefreshToken()) {
      if (tokenState.token && tokenState.expiresAt > now) {
        if (callback) callback(tokenState.token);
        return;
      }
      if (callback) callback(null);
      AuthService.redirectToLogin();
      return;
    }

    return AuthService.getIdTokenAsync().then(token => {
      if (callback) callback(token);
      return token;
    }, () => {
      if (callback) callback(null);
      return null;
    });
  }

  static getAccessToken(callback) {
    // Deprecated name kept for compatibility: the API uses the ID token.
    return AuthService.getIdToken(callback);
  }

  static getCurrentUser() {
    if (AuthService.isDisabled()) return null;
    const idToken = AuthService._readStorage('local', AUTH_STORAGE_KEYS.idToken);
    try {
      const claims = AuthService._validateIdToken(idToken, {});
      return mapUserFromClaims(claims);
    } catch (error) {
      return null;
    }
  }

  static getUserName(callback) {
    if (AuthService.isDisabled()) return;
    const user = AuthService.getCurrentUser();
    if (user) {
      if (callback) callback(user);
    } else {
      console.log('The user is not signed in');
      AuthService.redirectToLogin();
    }
  }

  static logout() {
    if (AuthService.isDisabled()) return;
    if (!AuthService.config) {
      try {
        AuthService.initialize();
      } catch (error) {
        AuthService.clearTokens();
        AuthService.clearRequestState();
        throw error;
      }
    }
    if (AuthService.isDisabled()) return;

    const win = getActiveWindow();
    const logoutUrl = buildLogoutUrl(AuthService.config);
    AuthService.clearTokens();
    AuthService.clearRequestState();
    AuthService.loginPromise = null;
    navigate(win, logoutUrl);
  }

  static redirectToLogin() {
    if (AuthService.isDisabled()) return;
    AuthService.login().catch(error => {
      AuthService.loginPromise = null;
      AuthService.handleAuthError(error);
    });
  }

  static handleAuthError(error) {
    AuthService.loginPromise = null;
    const message = errorMessage(error, 'Authentication failed. Please sign in again.');
    console.error(`Authentication Error: ${message}`);

    const win = getActiveWindow();
    const doc = win && win.document
      ? win.document
      : (typeof document !== 'undefined' ? document : null);
    if (!doc || typeof doc.getElementById !== 'function') return;
    const root = doc.getElementById('root');
    if (!root) return;
    if (typeof doc.createElement !== 'function') return;

    root.textContent = '';
    const container = doc.createElement('div');
    container.className = 'auth-error';
    const heading = doc.createElement('p');
    heading.textContent = message;
    container.appendChild(heading);
    const retryButton = doc.createElement('button');
    retryButton.type = 'button';
    retryButton.textContent = 'Sign in';
    retryButton.onclick = () => {
      AuthService.login().catch(retryError => AuthService.handleAuthError(retryError));
    };
    container.appendChild(retryButton);
    root.appendChild(container);
  }
}
