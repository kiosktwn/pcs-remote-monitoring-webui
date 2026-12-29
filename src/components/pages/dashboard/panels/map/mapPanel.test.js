// Copyright (c) Microsoft. All rights reserved.

import React from 'react';
import { vi } from 'vitest';
import { shallow } from 'enzyme';
import { AjaxError } from 'components/shared';
import { PanelError } from 'components/pages/dashboard/panel';
import { loadGoogleMaps, onGoogleMapsAuthFailure } from 'services';
import { MapPanel } from './mapPanel';

vi.mock('services', () => ({
  loadGoogleMaps: vi.fn(() => Promise.resolve()),
  onGoogleMapsAuthFailure: vi.fn(() => vi.fn())
}));

const createProps = (overrides = {}) => ({
  googleMapsKey: '',
  devices: {},
  devicesInAlert: {},
  mapKeyIsPending: false,
  isPending: false,
  error: undefined,
  t: key => key,
  ...overrides
});

describe('MapPanel Component', () => {
  beforeEach(() => {
    loadGoogleMaps.mockClear();
    onGoogleMapsAuthFailure.mockClear();
    delete window.google;
  });

  afterEach(() => {
    delete window.google;
  });

  it('shows a not-configured message when the API key is missing', () => {
    const wrapper = shallow(<MapPanel {...createProps()} />);
    expect(wrapper.find(PanelError).prop('children')).toBe('dashboard.panels.map.notConfiguredError');
    expect(loadGoogleMaps).not.toHaveBeenCalled();
  });

  it('shows the supplied Ajax error before a map error', () => {
    const error = { message: 'failed' };
    const wrapper = shallow(<MapPanel {...createProps({ googleMapsKey: 'key', error })} />);
    expect(wrapper.find(PanelError).find(AjaxError).prop('error')).toBe(error);
  });

  it('renders load and authentication errors', () => {
    const wrapper = shallow(<MapPanel {...createProps({ googleMapsKey: 'key' })} />);
    wrapper.instance().setState({ mapsError: 'loadError' });
    wrapper.update();
    expect(wrapper.find(PanelError).prop('children')).toBe('dashboard.panels.map.loadError');

    wrapper.instance().setState({ mapsError: 'authError' });
    wrapper.update();
    expect(wrapper.find(PanelError).prop('children')).toBe('dashboard.panels.map.authError');
  });

  it('loads Google Maps once when a key becomes available', () => {
    const wrapper = shallow(<MapPanel {...createProps({ googleMapsKey: 'key' })} />);
    expect(loadGoogleMaps).toHaveBeenCalledWith('key');
    wrapper.setProps({ googleMapsKey: 'key', devices: { device1: {} } });
    expect(loadGoogleMaps).toHaveBeenCalledTimes(1);
  });

  it('builds popup content safely for each severity', () => {
    const wrapper = shallow(<MapPanel {...createProps()} />);
    const popup = wrapper.instance().buildDevicePopup(
      { type: '<b>type</b>', name: '<img src=x onerror=alert(1)>' },
      'critical'
    );

    expect(popup.classList.contains('popup-content-box')).toBe(true);
    expect(popup.classList.contains('critical')).toBe(true);
    expect(popup.querySelector('.popup-type').textContent).toBe('<b>type</b>');
    expect(popup.querySelector('.popup-device-name').innerHTML).toContain('&lt;img');
  });

  it('creates Advanced Markers and opens an InfoWindow on click', () => {
    const addListener = vi.fn();
    class AdvancedMarkerElement {
      constructor(options) {
        this.options = options;
        this.addListener = addListener;
      }
      setMap = vi.fn();
    }
    window.google = { maps: { marker: { AdvancedMarkerElement } } };

    const wrapper = shallow(<MapPanel {...createProps()} />);
    const instance = wrapper.instance();
    const map = {};
    const infoWindow = {
      setContent: vi.fn(),
      setPosition: vi.fn(),
      open: vi.fn()
    };
    instance.map = map;
    instance.infoWindow = infoWindow;

    const pin = {
      properties: { name: 'device1', address: '', type: 'chiller' },
      position: { lat: 1, lng: 2 }
    };
    const marker = instance.createMarker(pin, 'alert');

    expect(marker.options.map).toBe(map);
    expect(marker.options.position).toEqual(pin.position);
    expect(marker.options.content.className).toBe('map-marker alert');
    expect(marker.options.content.title).toBe('device1');
    expect(addListener).toHaveBeenCalledWith('click', expect.any(Function));

    addListener.mock.calls[0][1]();
    expect(infoWindow.setContent).toHaveBeenCalled();
    expect(infoWindow.setPosition).toHaveBeenCalledWith(pin.position);
    expect(infoWindow.open).toHaveBeenCalledWith({ map, anchor: marker });

    instance.clearMarkers();
    expect(marker.setMap).toHaveBeenCalledWith(null);
  });

  it('groups geo-located devices by alert severity', () => {
    const wrapper = shallow(<MapPanel {...createProps()} />);
    const pins = wrapper.instance().devicesToPins(
      [
        { id: 'normal-device', type: 'type', properties: { Latitude: 1, Longitude: 2 } },
        { id: 'warning-device', type: 'type', properties: { Latitude: 3, Longitude: 4 } },
        { id: 'critical-device', type: 'type', properties: { Latitude: 5, Longitude: 6 } }
      ],
      {
        'warning-device': { severity: 'warning' },
        'critical-device': { severity: 'critical' }
      }
    );

    expect(pins.normal).toHaveLength(1);
    expect(pins.warning).toHaveLength(1);
    expect(pins.critical).toHaveLength(1);
    expect(pins.warning[0].position).toEqual({ lat: 3, lng: 4 });
  });

  it('zooms in and out and cleans up on unmount', () => {
    const unsubscribe = vi.fn();
    onGoogleMapsAuthFailure.mockReturnValue(unsubscribe);
    const wrapper = shallow(<MapPanel {...createProps()} />);
    const instance = wrapper.instance();
    instance.map = {
      getZoom: vi.fn(() => 11),
      setZoom: vi.fn()
    };
    instance.zoomIn();
    instance.zoomOut();
    expect(instance.map.setZoom.mock.calls).toEqual([[12], [10]]);

    wrapper.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(instance.map).toBeNull();
  });
});
