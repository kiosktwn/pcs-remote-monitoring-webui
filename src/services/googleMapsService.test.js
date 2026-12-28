// Copyright (c) Microsoft. All rights reserved.

const SCRIPT_ID = 'google-maps-script';

const loadService = () => require('./googleMapsService');

describe('googleMapsService', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
    delete window.google;
    delete window.gm_authFailure;
    delete window.__pcsGoogleMapsInit;
    const existingScript = document.getElementById(SCRIPT_ID);
    if (existingScript && existingScript.parentNode) {
      existingScript.parentNode.removeChild(existingScript);
    }
  });

  afterEach(() => {
    jest.useRealTimers();
    delete window.google;
    delete window.gm_authFailure;
    delete window.__pcsGoogleMapsInit;
  });

  it('rejects when no API key is supplied', () => {
    const { loadGoogleMaps } = loadService();
    return loadGoogleMaps('').then(
      () => {
        throw new Error('expected load to fail');
      },
      error => {
        expect(error.message).toContain('API key is required');
      }
    );
  });

  it('loads the Maps JavaScript API with an encoded key and resolves once initialized', () => {
    const { loadGoogleMaps } = loadService();
    const promise = loadGoogleMaps('key with spaces&more');
    const script = document.getElementById(SCRIPT_ID);

    expect(script).toBeTruthy();
    expect(script.src).toContain('https://maps.googleapis.com/maps/api/js');
    expect(script.src).toContain('key=key%20with%20spaces%26more');
    expect(script.src).toContain('libraries=marker');
    expect(script.src).toContain('callback=__pcsGoogleMapsInit');

    window.google = { maps: { Map: jest.fn() } };
    window.__pcsGoogleMapsInit();
    return promise.then(maps => expect(maps).toBe(window.google.maps));
  });

  it('shares a pending load between concurrent callers', () => {
    const { loadGoogleMaps } = loadService();
    const first = loadGoogleMaps('first-key');
    const second = loadGoogleMaps('second-key');

    expect(first).toBe(second);
    expect(document.querySelectorAll(`#${SCRIPT_ID}`).length).toBe(1);

    window.google = { maps: {} };
    window.__pcsGoogleMapsInit();
    return Promise.all([first, second]).then(() =>
      expect(loadGoogleMaps('third-key')).resolves.toBe(window.google.maps)
    );
  });

  it('removes the failed script and allows a retry', () => {
    const { loadGoogleMaps } = loadService();
    const first = loadGoogleMaps('bad-key');
    const firstScript = document.getElementById(SCRIPT_ID);

    firstScript.onerror();
    return first
      .then(() => {
        throw new Error('expected load to fail');
      })
      .catch(error => {
        expect(error.message).toContain('Failed to load Google Maps');
        expect(document.getElementById(SCRIPT_ID)).toBeNull();

        const second = loadGoogleMaps('good-key');
        expect(document.getElementById(SCRIPT_ID)).toBeTruthy();
        window.google = { maps: {} };
        window.__pcsGoogleMapsInit();
        return second;
      });
  });

  it('times out and cleans up when the callback never fires', () => {
    const { loadGoogleMaps } = loadService();
    const expectation = loadGoogleMaps('slow-key').then(
      () => {
        throw new Error('expected load to time out');
      },
      error => {
        expect(error.message).toContain('Timed out loading Google Maps');
      }
    );

    jest.runAllTimers();
    expect(document.getElementById(SCRIPT_ID)).toBeNull();
    return expectation;
  });

  it('subscribes to gm_authFailure, supports unsubscribe, and is sticky', () => {
    const { onGoogleMapsAuthFailure } = loadService();
    const handler = jest.fn();
    const unsubscribe = onGoogleMapsAuthFailure(handler);

    window.gm_authFailure();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].message).toContain('authentication failed');

    unsubscribe();
    window.gm_authFailure();
    expect(handler).toHaveBeenCalledTimes(1);

    const lateHandler = jest.fn();
    onGoogleMapsAuthFailure(lateHandler);
    expect(lateHandler).toHaveBeenCalledTimes(1);
  });

  it('preserves an existing gm_authFailure handler', () => {
    const previousHandler = jest.fn();
    window.gm_authFailure = previousHandler;
    const { onGoogleMapsAuthFailure } = loadService();
    onGoogleMapsAuthFailure(jest.fn());

    window.gm_authFailure();
    expect(previousHandler).toHaveBeenCalledTimes(1);
  });
});
