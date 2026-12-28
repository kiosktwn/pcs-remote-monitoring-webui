// Copyright (c) Microsoft. All rights reserved.

import React, { Component } from 'react';
import update from 'immutability-helper';
import { AjaxError, Indicator } from 'components/shared';
import {
  Panel,
  PanelHeader,
  PanelHeaderLabel,
  PanelContent,
  PanelOverlay,
  PanelError
} from 'components/pages/dashboard/panel';
import { loadGoogleMaps, onGoogleMapsAuthFailure } from 'services';
import './mapPanel.css';

const SEATTLE_CENTER = { lat: 47.6062, lng: -122.3320708 };
const DEFAULT_MAP_ZOOM = 11;
// Google Maps requires a Map ID for Advanced Markers. DEMO_MAP_ID is Google's
// documented placeholder for development and testing; configure a real Map ID
// before a production deployment.
const DEMO_MAP_ID = 'DEMO_MAP_ID';

const deviceToMapPin = ({ id, properties, type }) => ({
  properties: {
    name: id,
    address: properties.location || '',
    type
  },
  position: {
    lat: Number(properties.Latitude),
    lng: Number(properties.Longitude)
  }
});

export class MapPanel extends Component {
  state = {
    mapReady: false,
    mapsError: null
  };

  isUnmounted = false;
  map = null;
  infoWindow = null;
  markers = [];
  unsubscribeAuthFailure = null;

  componentDidMount() {
    this.isUnmounted = false;
    this.unsubscribeAuthFailure = onGoogleMapsAuthFailure(this.handleGoogleMapsAuthFailure);
    if (this.props.googleMapsKey) {
      this.loadMap(this.props.googleMapsKey);
    }
    this.calculatePins(this.props, true);
  }

  componentWillReceiveProps(nextProps) {
    if (!this.map && nextProps.googleMapsKey && nextProps.googleMapsKey !== this.loadedMapKey) {
      this.loadMap(nextProps.googleMapsKey);
    }
    this.calculatePins(nextProps);
  }

  componentWillUnmount() {
    this.isUnmounted = true;
    if (this.unsubscribeAuthFailure) {
      this.unsubscribeAuthFailure();
      this.unsubscribeAuthFailure = null;
    }
    this.clearMarkers();
    if (this.infoWindow && typeof this.infoWindow.close === 'function') {
      this.infoWindow.close();
    }
    this.map = null;
    this.infoWindow = null;
  }

  handleGoogleMapsAuthFailure = () => {
    if (!this.isUnmounted) {
      this.setState({ mapsError: 'authError' });
    }
  };

  loadMap(apiKey) {
    if (!apiKey || this.map || this.mapLoading) return;
    this.loadedMapKey = apiKey;
    this.mapLoading = true;
    if (this.state.mapsError || this.state.mapReady) {
      this.setState({ mapsError: null, mapReady: false });
    }
    loadGoogleMaps(apiKey)
      .then(() => {
        this.mapLoading = false;
        if (this.isUnmounted) return;
        const initialized = this.initializeMap();
        this.setState({ mapReady: initialized });
        this.calculatePins(this.props, true);
      })
      .catch(() => {
        this.mapLoading = false;
        if (this.isUnmounted) return;
        this.setState({ mapsError: 'loadError' });
      });
  }

  initializeMap() {
    const mapElement = document.getElementById('map');
    if (!mapElement || !window.google || !window.google.maps) return false;
    const googleMaps = window.google.maps;
    this.map = new googleMaps.Map(mapElement, {
      center: { lat: SEATTLE_CENTER.lat, lng: SEATTLE_CENTER.lng },
      zoom: DEFAULT_MAP_ZOOM,
      mapId: DEMO_MAP_ID,
      fullscreenControl: false
    });
    this.infoWindow = new googleMaps.InfoWindow();
    this.markers = [];
    return true;
  }

  createMarker(pin, classname) {
    const googleMaps = window.google.maps;
    const markerLibrary = googleMaps.marker || {};
    const markerOptions = {
      map: this.map,
      position: pin.position,
      title: pin.properties.name
    };
    let marker;
    if (markerLibrary.AdvancedMarkerElement) {
      const markerContent = document.createElement('div');
      markerContent.className = `map-marker ${classname}`;
      markerContent.title = pin.properties.name;
      markerOptions.content = markerContent;
      marker = new markerLibrary.AdvancedMarkerElement(markerOptions);
    } else {
      marker = new googleMaps.Marker(markerOptions);
    }
    marker.addListener('click', () => {
      this.openDevicePopup(pin.properties, classname, pin.position, marker);
    });
    this.markers.push(marker);
    return marker;
  }

  openDevicePopup(properties, classname, position, marker) {
    if (!this.map || !this.infoWindow) return;
    this.infoWindow.setContent(this.buildDevicePopup(properties, classname));
    if (typeof this.infoWindow.setPosition === 'function') {
      this.infoWindow.setPosition(position);
    }
    this.infoWindow.open({ map: this.map, anchor: marker });
  }

  clearMarkers() {
    this.markers.forEach(marker => {
      if (marker && typeof marker.setMap === 'function') {
        marker.setMap(null);
      } else if (marker) {
        marker.map = null;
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
      (props.googleMapsKey && !this.props.googleMapsKey) ||
      (mounting && props.googleMapsKey && deviceIds.length > 0);

    const geoLocatedDevices = this.extractGeoLocatedDevices(devices);
    if (this.map && geoLocatedDevices.length > 0 && props.devicesInAlert) {
      const { normal, warning, critical } = this.devicesToPins(geoLocatedDevices, props.devicesInAlert);
      this.clearMarkers();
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
      .filter(({ properties }) => properties && properties.Latitude && properties.Longitude);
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
    if (!this.map || !pins || !pins.length || !window.google || !window.google.maps) return;
    const bounds = new window.google.maps.LatLngBounds();
    pins.forEach(pin => bounds.extend(pin.position));
    this.map.fitBounds(bounds, 50);
  }

  zoomIn = () => {
    if (!this.map) return;
    const currZoom = this.map.getZoom();
    this.map.setZoom(currZoom + 1);
  };

  zoomOut = () => {
    if (!this.map) return;
    const currZoom = this.map.getZoom();
    this.map.setZoom(currZoom - 1);
  };

  render() {
    const { t, isPending, mapKeyIsPending, error, googleMapsKey } = this.props;
    const { mapReady, mapsError } = this.state;
    const missingKey = !mapKeyIsPending && !googleMapsKey;
    const mapIsLoading = !!googleMapsKey && !missingKey && !mapReady && !mapsError;
    const showOverlay = !error && !missingKey && (mapIsLoading || (isPending && mapKeyIsPending));
    let mapErrorMessage;
    if (mapsError === 'authError') {
      mapErrorMessage = t('dashboard.panels.map.authError');
    } else if (mapsError === 'loadError') {
      mapErrorMessage = t('dashboard.panels.map.loadError');
    }

    return (
      <Panel className="map-panel-container">
        <PanelHeader>
          <PanelHeaderLabel>{t('dashboard.panels.map.header')}</PanelHeaderLabel>
          {!showOverlay && isPending && <Indicator size="small" />}
        </PanelHeader>
        <PanelContent className="map-panel-container">
          <div id="map"></div>
          <button className="zoom-btn zoom-in" onClick={this.zoomIn}>+</button>
          <button className="zoom-btn zoom-out" onClick={this.zoomOut}>-</button>
        </PanelContent>
        {showOverlay && <PanelOverlay><Indicator /></PanelOverlay>}
        {missingKey && <PanelError>{t('dashboard.panels.map.notConfiguredError')}</PanelError>}
        {error && <PanelError><AjaxError t={t} error={error} /></PanelError>}
        {!error && !missingKey && mapErrorMessage && <PanelError>{mapErrorMessage}</PanelError>}
      </Panel>
    );
  }
}
