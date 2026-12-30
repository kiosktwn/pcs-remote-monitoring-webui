// Copyright (c) Microsoft. All rights reserved.

import React, { Component } from 'react';
import update from 'immutability-helper';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { AjaxError, Indicator } from 'components/shared';
import {
  Panel,
  PanelHeader,
  PanelHeaderLabel,
  PanelContent,
  PanelOverlay,
  PanelError,
  PanelMsg
} from 'components/pages/dashboard/panel';
import './mapPanel.css';

const SEATTLE_CENTER = { lat: 47.6062, lng: -122.3320708 };
const DEFAULT_MAP_ZOOM = 11;
const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const toCoordinate = value => {
  if (value === undefined || value === null || value === '') return null;
  const coordinate = Number(value);
  return Number.isFinite(coordinate) ? coordinate : null;
};

const getDeviceCoordinates = properties => {
  if (!properties) return null;
  const lat = toCoordinate(
    properties.Latitude !== undefined ? properties.Latitude : properties.latitude
  );
  const lng = toCoordinate(
    properties.Longitude !== undefined ? properties.Longitude : properties.longitude
  );
  return lat === null || lng === null ? null : { lat, lng };
};

const deviceToMapPin = ({ id, properties, type }) => {
  const coordinates = getDeviceCoordinates(properties) || { lat: 0, lng: 0 };
  return {
    properties: {
      name: id,
      address: properties.location || '',
      type
    },
    position: coordinates
  };
};

export class MapPanel extends Component {
  state = {
    mapReady: false,
    mapsError: null
  };

  isUnmounted = false;
  map = null;
  tileLayer = null;
  markers = [];

  componentDidMount() {
    this.isUnmounted = false;
    try {
      const mapReady = this.initializeMap();
      this.setState({ mapReady, mapsError: null });
      if (mapReady) {
        this.calculatePins(this.props, true);
      }
    } catch (error) {
      this.setState({ mapReady: false, mapsError: 'loadError' });
    }
  }

  componentWillReceiveProps(nextProps) {
    this.calculatePins(nextProps);
  }

  componentWillUnmount() {
    this.isUnmounted = true;
    this.clearMarkers();
    if (this.tileLayer && typeof this.tileLayer.remove === 'function') {
      this.tileLayer.remove();
    }
    if (this.map && typeof this.map.remove === 'function') {
      this.map.remove();
    }
    this.tileLayer = null;
    this.map = null;
  }

  handleTileError = () => {
    if (!this.isUnmounted) {
      this.setState({ mapsError: 'tileError' });
    }
  };

  handleTileLoad = () => {
    if (!this.isUnmounted && this.state.mapsError === 'tileError') {
      this.setState({ mapsError: null });
    }
  };

  initializeMap() {
    const mapElement = document.getElementById('map');
    if (!mapElement || !L || typeof L.map !== 'function') return false;
    this.map = L.map(mapElement, {
      center: [SEATTLE_CENTER.lat, SEATTLE_CENTER.lng],
      zoom: DEFAULT_MAP_ZOOM,
      // The panel renders its own themed +/- buttons, so disable Leaflet's
      // default control to avoid duplicate zoom controls.
      zoomControl: false,
      scrollWheelZoom: true,
      touchZoom: true,
      dragging: true,
      doubleClickZoom: true,
      keyboard: true,
      attributionControl: true
    });
    this.tileLayer = L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19
    });
    if (this.tileLayer && typeof this.tileLayer.on === 'function') {
      this.tileLayer.on('tileerror', this.handleTileError);
      this.tileLayer.on('tileload', this.handleTileLoad);
    }
    if (this.tileLayer && typeof this.tileLayer.addTo === 'function') {
      this.tileLayer.addTo(this.map);
    }
    this.markers = [];
    return true;
  }

  createMarker(pin, classname) {
    const markerElement = document.createElement('div');
    markerElement.className = `map-marker ${classname}`;
    markerElement.title = pin.properties.name;
    const icon = L.divIcon({
      className: 'map-marker-icon',
      html: markerElement,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
      popupAnchor: [0, -9]
    });
    const marker = L.marker([pin.position.lat, pin.position.lng], {
      icon,
      title: pin.properties.name
    });
    if (typeof marker.addTo === 'function') marker.addTo(this.map);
    if (typeof marker.bindPopup === 'function') {
      marker.bindPopup(this.buildDevicePopup(pin.properties, classname), {
        className: 'device-map-popup'
      });
    }
    this.markers.push(marker);
    return marker;
  }

  clearMarkers() {
    this.markers.forEach(marker => {
      if (marker && typeof marker.remove === 'function') {
        marker.remove();
      } else if (marker && this.map && typeof this.map.removeLayer === 'function') {
        this.map.removeLayer(marker);
      }
    });
    this.markers = [];
  }

  buildDevicePopup = (properties, classname) => {
    const popupContentBox = document.createElement('div');
    popupContentBox.classList.add('popup-content-box');
    popupContentBox.classList.add(classname);

    const popupType = document.createElement('div');
    popupType.classList.add('popup-type');
    popupType.textContent = properties.type;

    const popupDeviceName = document.createElement('div');
    popupDeviceName.classList.add('popup-device-name');
    popupDeviceName.textContent = properties.name;

    popupContentBox.appendChild(popupType);
    popupContentBox.appendChild(popupDeviceName);

    return popupContentBox;
  };

  calculatePins(props, mounting = false) {
    const devices = props.devices || {};
    const deviceIds = Object.keys(devices);
    const prevDeviceIds = Object.keys(this.props.devices || {});
    const boundZoomToDevices = (deviceIds.length > 0 && prevDeviceIds.length === 0) ||
      (mounting && deviceIds.length > 0);

    const geoLocatedDevices = this.extractGeoLocatedDevices(devices);
    if (!this.map) return;
    this.clearMarkers();
    if (geoLocatedDevices.length > 0) {
      const { normal, warning, critical } = this.devicesToPins(
        geoLocatedDevices,
        props.devicesInAlert || {}
      );
      normal.forEach(pin => this.createMarker(pin, 'nominal'));
      warning.forEach(pin => this.createMarker(pin, 'warning'));
      critical.forEach(pin => this.createMarker(pin, 'alert'));
      if (boundZoomToDevices) {
        this.zoomToPins([].concat(normal, warning, critical));
      }
    }
  }

  extractGeoLocatedDevices(devices) {
    return Object.keys(devices)
      .map(key => devices[key])
      .filter(device => getDeviceCoordinates(device && device.properties));
  }

  devicesToPins(devices, devicesInAlert) {
    return devices.reduce((acc, device) => {
      const devicePin = deviceToMapPin(device);
      const category = device.id in devicesInAlert
        ? devicesInAlert[device.id].severity
        : 'normal';
      if (category === 'normal' || category === 'warning' || category === 'critical') {
        return update(acc, { [category]: { $push: [devicePin] } });
      }
      return acc;
    }, { normal: [], warning: [], critical: [] });
  }

  zoomToPins(pins) {
    if (!this.map || !pins || !pins.length) return;
    const positions = pins.map(pin => [pin.position.lat, pin.position.lng]);
    if (typeof this.map.fitBounds === 'function') {
      this.map.fitBounds(positions, { padding: [50, 50] });
    }
  }

  zoomIn = () => {
    if (!this.map) return;
    if (typeof this.map.zoomIn === 'function') {
      this.map.zoomIn();
    } else {
      this.map.setZoom(this.map.getZoom() + 1);
    }
  };

  zoomOut = () => {
    if (!this.map) return;
    if (typeof this.map.zoomOut === 'function') {
      this.map.zoomOut();
    } else {
      this.map.setZoom(this.map.getZoom() - 1);
    }
  };

  render() {
    const { t, isPending, error, devices } = this.props;
    const { mapReady, mapsError } = this.state;
    const showOverlay = !error && isPending && !mapReady;
    const deviceCount = Object.keys(devices || {}).length;
    const hasGeoLocatedDevices = this.extractGeoLocatedDevices(devices || {}).length > 0;
    const noLocations = !error && !isPending && !mapsError && deviceCount > 0 && !hasGeoLocatedDevices;
    let mapErrorMessage;
    if (mapsError === 'loadError') {
      mapErrorMessage = t('dashboard.panels.map.loadError');
    } else if (mapsError === 'tileError') {
      mapErrorMessage = t('dashboard.panels.map.tileError');
    }

    return (
      <Panel className="map-panel-container">
        <PanelHeader>
          <PanelHeaderLabel>{t('dashboard.panels.map.header')}</PanelHeaderLabel>
          {!showOverlay && isPending && <Indicator size="small" />}
        </PanelHeader>
        <PanelContent className="map-panel-container">
          {/* The map container is a stacking context (see SCSS) so Leaflet's
              internal panes/controls stay below the panel's own controls. */}
          <div
            id="map"
            tabIndex={0}
            aria-label={t('dashboard.panels.map.header')}
          ></div>
          <button
            type="button"
            className="zoom-btn zoom-in"
            aria-label={t('dashboard.panels.map.zoomIn')}
            title={t('dashboard.panels.map.zoomIn')}
            onClick={this.zoomIn}
          >+</button>
          <button
            type="button"
            className="zoom-btn zoom-out"
            aria-label={t('dashboard.panels.map.zoomOut')}
            title={t('dashboard.panels.map.zoomOut')}
            onClick={this.zoomOut}
          >-</button>
        </PanelContent>
        {showOverlay && <PanelOverlay><Indicator /></PanelOverlay>}
        {error && <PanelError><AjaxError t={t} error={error} /></PanelError>}
        {!error && mapErrorMessage && <PanelError>{mapErrorMessage}</PanelError>}
        {noLocations && (
          <PanelMsg className="map-panel-message">{t('dashboard.panels.map.noLocations')}</PanelMsg>
        )}
      </Panel>
    );
  }
}
