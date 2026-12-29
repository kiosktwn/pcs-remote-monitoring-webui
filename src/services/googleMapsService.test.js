// Copyright (c) Microsoft. All rights reserved.

import { vi } from 'vitest';

const SCRIPT_ID = 'google-maps-script';

const loadService = async () => {
  vi.resetModules();
  return import('./googleMapsService');
};

describe('googleMapsService', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    delete window.google;
    delete window.gm_authFailure;
    delete window.__pcsGoogleMapsInit;
    const existingScript = document.getElementById(SCRIPT_ID);
    if (existingScript && existingScript.parentNode) {
      existingScript.parentNode.removeChild(existingScript);
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    delete window.google;
    delete window.gm_authFailure;
    delete window.__pcsGoogleMapsInit;
  });

  it('rejects when no API key is supplied', async () => {
    const { loadGoogleMaps } = await loadService();
    await expect(loadGoogleMaps('')).rejects.toThrow('API key is required');
  });

  it('rejects whitespace and placeholder API keys', async () => {
    const { loadGoogleMaps } = await loadService();
    await expect(loadGoogleMaps('   ')).rejects.toThrow('API key is required');
    await expect(loadGoogleMaps('not-configured')).rejects.toThrow('API key is required');
  });

  it('loads the Maps JavaScript API with an encoded key and resolves once initialized', async () => {
    const { loadGoogleMaps } = await loadService();
    const promise = loadGoogleMaps('key with spaces&more');
    const script = document.getElementById(SCRIPT_ID);

    expect(script).toBeTruthy();
    expect(script.src).toContain('https://maps.googleapis.com/maps/api/js');
    expect(script.src).toContain('key=key%20with%20spaces%26more');
    expect(script.src).toContain('libraries=marker');
    expect(script.src).toContain('callback=__pcsGoogleMapsInit');

    window.google = { maps: { Map: vi.fn() } };
    window.__pcsGoogleMapsInit();
    const maps = await promise;
    expect(maps).toBe(window.google.maps);
  });

  it('shares a pending load between concurrent callers', async () => {
    const { loadGoogleMaps } = await loadService();
    const first = loadGoogleMaps('first-key');
    const second = loadGoogleMaps('second-key');

    expect(first).toBe(second);
    expect(document.querySelectorAll(`#${SCRIPT_ID}`).length).toBe(1);

    window.google = { maps: {} };
    window.__pcsGoogleMapsInit();
    await Promise.all([first, second]);
    await expect(loadGoogleMaps('third-key')).resolves.toBe(window.google.maps);
  });

  it('removes the failed script and allows a retry', async () => {
    const { loadGoogleMaps } = await loadService();
    const first = loadGoogleMaps('bad-key');
    const firstScript = document.getElementById(SCRIPT_ID);

    firstScript.onerror();
    await expect(first).rejects.toThrow('Failed to load Google Maps');
    expect(document.getElementById(SCRIPT_ID)).toBeNull();

    const second = loadGoogleMaps('good-key');
    expect(document.getElementById(SCRIPT_ID)).toBeTruthy();
    window.google = { maps: {} };
    window.__pcsGoogleMapsInit();
    await second;
  });

  it('times out and cleans up when the callback never fires', async () => {
    const { loadGoogleMaps } = await loadService();
    const expectation = loadGoogleMaps('slow-key');
    expectation.catch(() => {});

    vi.runAllTimers();
    expect(document.getElementById(SCRIPT_ID)).toBeNull();
    await expect(expectation).rejects.toThrow('Timed out loading Google Maps');
  });

  it('subscribes to gm_authFailure, supports unsubscribe, and is sticky', async () => {
    const { onGoogleMapsAuthFailure } = await loadService();
    const handler = vi.fn();
    const unsubscribe = onGoogleMapsAuthFailure(handler);

    window.gm_authFailure();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].message).toContain('authentication failed');

    unsubscribe();
    window.gm_authFailure();
    expect(handler).toHaveBeenCalledTimes(1);

    const lateHandler = vi.fn();
    onGoogleMapsAuthFailure(lateHandler);
    expect(lateHandler).toHaveBeenCalledTimes(1);
  });

  it('preserves an existing gm_authFailure handler', async () => {
    const previousHandler = vi.fn();
    window.gm_authFailure = previousHandler;
    const { onGoogleMapsAuthFailure } = await loadService();
    onGoogleMapsAuthFailure(vi.fn());

    window.gm_authFailure();
    expect(previousHandler).toHaveBeenCalledTimes(1);
  });
});
