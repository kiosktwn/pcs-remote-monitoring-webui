// Copyright (c) Microsoft. All rights reserved.

import React from 'react';
import { vi } from 'vitest';
import { shallow } from 'enzyme';
import L from 'leaflet';
import { AjaxError } from 'components/shared';
import { PanelError, PanelMsg } from 'components/pages/dashboard/panel';
import { MapPanel } from './mapPanel';

vi.mock('leaflet', () => ({
  default: {
    map: vi.fn(),
    tileLayer: vi.fn(),
    marker: vi.fn(),
    divIcon: vi.fn(options => options)
  }
}));

const createProps = (overrides = {}) => ({
  devices: {},
  devicesInAlert: {},
  isPending: false,
  error: undefined,
  t: key => key,
  ...overrides
});

describe('MapPanel Component', () => {
  let mapContainer;
  let map;
  let tileLayer;
  let markers;

  beforeEach(() => {
    mapContainer = document.createElement('div');
    mapContainer.id = 'map';
    document.body.appendChild(mapContainer);
    markers = [];
    map = {
      fitBounds: vi.fn(),
      zoomIn: vi.fn(),
      zoomOut: vi.fn(),
      remove: vi.fn(),
      removeLayer: vi.fn(),
      getZoom: vi.fn(() => 11),
      setZoom: vi.fn()
    };
    tileLayer = {
      on: vi.fn(),
      addTo: vi.fn(),
      remove: vi.fn()
    };
    L.map.mockReturnValue(map);
    L.tileLayer.mockReturnValue(tileLayer);
    L.divIcon.mockImplementation(options => options);
    L.marker.mockImplementation((latlng, options) => {
      const marker = {
        latlng,
        options,
        addTo: vi.fn(() => marker),
        bindPopup: vi.fn(() => marker),
        remove: vi.fn()
      };
      markers.push(marker);
      return marker;
    });
  });

  afterEach(() => {
    mapContainer.remove();
    vi.clearAllMocks();
  });

  it('initializes a free OpenStreetMap tile layer without an API key', () => {
    shallow(<MapPanel {...createProps()} />);

    expect(L.map).toHaveBeenCalledWith(mapContainer, expect.objectContaining({
      zoom: 11,
      zoomControl: false,
      scrollWheelZoom: true,
      touchZoom: true,
      dragging: true,
      doubleClickZoom: true,
      keyboard: true,
      attributionControl: true
    }));
    expect(L.tileLayer).toHaveBeenCalledWith(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      expect.objectContaining({
        attribution: expect.stringContaining('OpenStreetMap'),
        maxZoom: 19
      })
    );
    expect(tileLayer.on).toHaveBeenCalledWith('tileerror', expect.any(Function));
    expect(tileLayer.on).toHaveBeenCalledWith('tileload', expect.any(Function));
    expect(tileLayer.addTo).toHaveBeenCalledWith(map);
  });

  it('renders a focusable map container with accessible custom zoom buttons', () => {
    const wrapper = shallow(<MapPanel {...createProps()} />);
    const mapNode = wrapper.find('#map');

    expect(mapNode.prop('tabIndex')).toBe(0);
    expect(mapNode.prop('aria-label')).toBe('dashboard.panels.map.header');
    expect(mapNode.prop('style')).toBeUndefined();

    const zoomIn = wrapper.find('button.zoom-btn.zoom-in');
    const zoomOut = wrapper.find('button.zoom-btn.zoom-out');
    expect(zoomIn.prop('type')).toBe('button');
    expect(zoomIn.prop('aria-label')).toBe('dashboard.panels.map.zoomIn');
    expect(zoomOut.prop('type')).toBe('button');
    expect(zoomOut.prop('aria-label')).toBe('dashboard.panels.map.zoomOut');

    zoomIn.simulate('click');
    zoomOut.simulate('click');
    expect(map.zoomIn).toHaveBeenCalledTimes(1);
    expect(map.zoomOut).toHaveBeenCalledTimes(1);
  });

  it('shows the supplied Ajax error before a map error', () => {
    const error = { message: 'failed' };
    const wrapper = shallow(<MapPanel {...createProps({ error })} />);
    wrapper.instance().setState({ mapsError: 'loadError' });
    wrapper.update();

    expect(wrapper.find(PanelError).find(AjaxError).prop('error')).toBe(error);
    expect(wrapper.find(PanelError).prop('children')).not.toBe('dashboard.panels.map.loadError');
  });

  it('renders load and tile errors', () => {
    const wrapper = shallow(<MapPanel {...createProps()} />);
    wrapper.instance().setState({ mapsError: 'loadError' });
    wrapper.update();
    expect(wrapper.find(PanelError).prop('children')).toBe('dashboard.panels.map.loadError');

    wrapper.instance().setState({ mapsError: 'tileError' });
    wrapper.update();
    expect(wrapper.find(PanelError).prop('children')).toBe('dashboard.panels.map.tileError');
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

  it('creates Leaflet markers with safe popup DOM and severity classes', () => {
    const devices = {
      normalDevice: {
        id: 'normalDevice',
        type: 'chiller',
        properties: { Latitude: 1, Longitude: 2 }
      },
      warningDevice: {
        id: 'warningDevice',
        type: 'elevator',
        properties: { latitude: 3, longitude: 4 }
      },
      criticalDevice: {
        id: 'criticalDevice',
        type: 'engine',
        properties: { Latitude: 0, Longitude: 0 }
      }
    };
    const devicesInAlert = {
      warningDevice: { severity: 'warning' },
      criticalDevice: { severity: 'critical' }
    };
    const wrapper = shallow(<MapPanel {...createProps({ devices, devicesInAlert })} />);

    expect(markers).toHaveLength(3);
    expect(markers.map(marker => marker.latlng)).toEqual([[1, 2], [3, 4], [0, 0]]);
    const criticalMarker = markers[2];
    expect(criticalMarker.options.icon.html.className).toBe('map-marker alert');
    expect(criticalMarker.options.icon.html.title).toBe('criticalDevice');
    expect(criticalMarker.options.title).toBe('criticalDevice');
    expect(criticalMarker.bindPopup).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      { className: 'device-map-popup' }
    );
    const popup = criticalMarker.bindPopup.mock.calls[0][0];
    expect(popup.querySelector('.popup-type').textContent).toBe('engine');
    expect(popup.querySelector('.popup-device-name').textContent).toBe('criticalDevice');
    expect(map.fitBounds).toHaveBeenCalledWith([[1, 2], [3, 4], [0, 0]], { padding: [50, 50] });

    wrapper.setProps({ devices: { empty: { id: 'empty', properties: {} } }, devicesInAlert: {} });
    expect(markers.every(marker => marker.remove.mock.calls.length === 1)).toBe(true);
  });

  it('groups geo-located devices by alert severity and accepts zero coordinates', () => {
    const wrapper = shallow(<MapPanel {...createProps()} />);
    const instance = wrapper.instance();
    const pins = instance.devicesToPins(
      [
        { id: 'normal-device', type: 'type', properties: { Latitude: 0, Longitude: 0 } },
        { id: 'warning-device', type: 'type', properties: { latitude: 3, longitude: 4 } },
        { id: 'critical-device', type: 'type', properties: { Latitude: 5, Longitude: 6 } }
      ],
      {
        'warning-device': { severity: 'warning' },
        'critical-device': { severity: 'critical' }
      }
    );

    expect(pins.normal).toHaveLength(1);
    expect(pins.normal[0].position).toEqual({ lat: 0, lng: 0 });
    expect(pins.warning).toHaveLength(1);
    expect(pins.warning[0].position).toEqual({ lat: 3, lng: 4 });
    expect(pins.critical).toHaveLength(1);
    expect(instance.extractGeoLocatedDevices({
      missing: { id: 'missing', properties: {} },
      invalid: { id: 'invalid', properties: { Latitude: '', Longitude: 2 } },
      valid: { id: 'valid', properties: { Latitude: 0, Longitude: 0 } }
    })).toHaveLength(1);
  });

  it('shows a hint when devices have no location data', () => {
    const wrapper = shallow(<MapPanel {...createProps({
      devices: { device1: { id: 'device1', properties: {} } }
    })} />);
    expect(wrapper.find(PanelMsg).prop('children')).toBe('dashboard.panels.map.noLocations');
    expect(wrapper.find(PanelMsg).prop('className')).toBe('map-panel-message');
    expect(wrapper.find('#map')).toHaveLength(1);

    wrapper.setProps({ isPending: true });
    expect(wrapper.find(PanelMsg)).toHaveLength(0);
  });

  it('zooms in and out and cleans up on unmount', () => {
    const devices = {
      device1: { id: 'device1', type: 'chiller', properties: { Latitude: 1, Longitude: 2 } }
    };
    const wrapper = shallow(<MapPanel {...createProps({ devices })} />);
    const instance = wrapper.instance();
    instance.zoomIn();
    instance.zoomOut();
    expect(map.zoomIn).toHaveBeenCalledTimes(1);
    expect(map.zoomOut).toHaveBeenCalledTimes(1);

    wrapper.unmount();
    expect(markers[0].remove).toHaveBeenCalledTimes(1);
    expect(tileLayer.remove).toHaveBeenCalledTimes(1);
    expect(map.remove).toHaveBeenCalledTimes(1);
    expect(instance.map).toBeNull();
  });
});
