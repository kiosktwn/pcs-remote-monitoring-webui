// Copyright (c) Microsoft. All rights reserved.

const GOOGLE_MAPS_API_URL = 'https://maps.googleapis.com/maps/api/js';
const GOOGLE_MAPS_SCRIPT_ID = 'google-maps-script';
const GOOGLE_MAPS_CALLBACK = '__pcsGoogleMapsInit';
const GOOGLE_MAPS_LOAD_TIMEOUT = 15000;
const GOOGLE_MAPS_AUTH_FAILURE_MESSAGE = 'Google Maps authentication failed';

let loadPromise = null;
let authFailureHandlers = [];
let authFailureDetected = false;
let authFailureHookInstalled = false;

const INVALID_API_KEY_VALUES = [
  'not-configured',
  'undefined',
  'null',
  'placeholder',
  'changeme',
  'your-api-key',
  'replace-me',
  'replace-with-google-maps-api-key'
];

export const sanitizeGoogleMapsApiKey = value => {
  if (value === undefined || value === null) return '';
  const key = String(value).trim();
  if (!key) return '';
  if (INVALID_API_KEY_VALUES.includes(key.toLowerCase())) return '';
  return key;
};

const getWindow = () => (typeof window !== 'undefined' ? window : undefined);

const mapsApiAvailable = () => {
  const win = getWindow();
  return !!(win && win.google && win.google.maps);
};

const ensureAuthFailureHook = () => {
  const win = getWindow();
  if (!win || authFailureHookInstalled) return;
  authFailureHookInstalled = true;
  const previousHandler = win.gm_authFailure;
  win.gm_authFailure = () => {
    authFailureDetected = true;
    const error = new Error(GOOGLE_MAPS_AUTH_FAILURE_MESSAGE);
    authFailureHandlers.slice().forEach(handler => handler(error));
    if (typeof previousHandler === 'function') previousHandler();
  };
};

/**
 * Loads the Google Maps JavaScript API using the runtime supplied API key.
 * Concurrent callers share the same request, and failed loads can be retried.
 */
export const loadGoogleMaps = apiKey => {
  const win = getWindow();
  const key = sanitizeGoogleMapsApiKey(apiKey);
  if (!key) {
    return Promise.reject(new Error('A Google Maps API key is required'));
  }
  if (!win) {
    return Promise.reject(new Error('Google Maps is not available in this environment'));
  }
  if (mapsApiAvailable()) {
    return Promise.resolve(win.google.maps);
  }
  if (loadPromise) {
    return loadPromise;
  }

  ensureAuthFailureHook();

  loadPromise = new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    const script = win.document.createElement('script');

    const cleanup = () => {
      if (timer) win.clearTimeout(timer);
      script.onerror = null;
      script.onload = null;
    };

    const fail = error => {
      if (settled) return;
      settled = true;
      cleanup();
      loadPromise = null;
      if (script.parentNode) script.parentNode.removeChild(script);
      reject(error);
    };

    const succeed = () => {
      if (settled) return;
      settled = true;
      cleanup();
      loadPromise = null;
      if (!mapsApiAvailable()) {
        reject(new Error('Google Maps API did not initialize'));
        return;
      }
      resolve(win.google.maps);
    };

    timer = win.setTimeout(
      () => fail(new Error('Timed out loading Google Maps')),
      GOOGLE_MAPS_LOAD_TIMEOUT
    );

    win[GOOGLE_MAPS_CALLBACK] = succeed;
    script.id = GOOGLE_MAPS_SCRIPT_ID;
    script.async = true;
    script.defer = true;
    script.src = `${GOOGLE_MAPS_API_URL}?key=${encodeURIComponent(key)}`
      + `&v=weekly&libraries=marker&loading=async&callback=${GOOGLE_MAPS_CALLBACK}`;
    script.onerror = () => fail(new Error('Failed to load Google Maps'));

    const existingScript = win.document.getElementById(GOOGLE_MAPS_SCRIPT_ID);
    if (existingScript && existingScript.parentNode) {
      existingScript.parentNode.removeChild(existingScript);
    }
    win.document.head.appendChild(script);
  });

  return loadPromise;
};

/**
 * Registers a callback invoked when the Google Maps API rejects the key.
 * Returns a function that unsubscribes the callback.
 */
export const onGoogleMapsAuthFailure = handler => {
  if (typeof handler !== 'function') {
    return () => {};
  }
  ensureAuthFailureHook();
  if (authFailureDetected) {
    handler(new Error(GOOGLE_MAPS_AUTH_FAILURE_MESSAGE));
  }
  authFailureHandlers.push(handler);
  return () => {
    authFailureHandlers = authFailureHandlers.filter(current => current !== handler);
  };
};
