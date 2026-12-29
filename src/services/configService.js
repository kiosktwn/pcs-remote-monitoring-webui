// Copyright (c) Microsoft. All rights reserved.

import Config from 'app.config';
import { HttpClient } from './httpClient';
import { Observable } from 'rxjs';
import { sanitizeGoogleMapsApiKey } from './googleMapsService';
import {
  prepareLogoResponse,
  toDeviceGroupFiltersModel,
  toDeviceGroupModel,
  toDeviceGroupsModel,
  toSolutionSettingThemeModel
} from './models';

const ENDPOINT = Config.serviceUrls.config;

const getRuntimeGoogleMapsApiKey = () => {
  try {
    const deployment = (typeof globalThis !== 'undefined' && globalThis.DeploymentConfig) ||
      (typeof window !== 'undefined' && window.DeploymentConfig);
    return sanitizeGoogleMapsApiKey(deployment && deployment.googleMapsApiKey);
  } catch (error) {
    return '';
  }
};

/** Contains methods for calling the config service */
export class ConfigService {

  /** Returns a the account's device groups */
  static getDeviceGroups() {
    return HttpClient.get(`${ENDPOINT}devicegroups`)
      .map(toDeviceGroupsModel);
  }

  /** Creates a new device group */
  static createDeviceGroup(payload) {
    return HttpClient.post(`${ENDPOINT}devicegroups`, payload)
      .map(toDeviceGroupModel);
  }

  static updateDeviceGroup(id, payload) {
    return HttpClient.put(`${ENDPOINT}devicegroups/${id}`, payload)
      .map(toDeviceGroupModel);
  }

  /** Delete a device group */
  static deleteDeviceGroup(id) {
    return HttpClient.delete(`${ENDPOINT}devicegroups/${id}`)
      .map(_ => id);
  }

  /** Returns the account's device group filters */
  static getDeviceGroupFilters() {
    return HttpClient.get(`${ENDPOINT}devicegroupfilters`)
      .map(toDeviceGroupFiltersModel);
  }

  /** Returns the Google Maps API key for the account */
  static getGoogleMapsKey() {
    const runtimeKey = getRuntimeGoogleMapsApiKey();
    if (runtimeKey) {
      return Observable.of(runtimeKey);
    }
    return HttpClient.get(`${ENDPOINT}solution-settings/theme`)
      .map(toSolutionSettingThemeModel)
      .map(response => sanitizeGoogleMapsApiKey(response.googleMapsKey))
      .catch(() => Observable.of(''));
  }

  static getLogo() {
    var options = {};
    options.responseType = 'blob';
    options.headers = {
      'Accept': undefined,
      'Content-Type': undefined
    }
    return HttpClient.get(`${ENDPOINT}solution-settings/logo`, options)
      .map(prepareLogoResponse);
  }

  static setLogo(logo, header) {
    const options = {
      headers: header,
      responseType: 'blob'
    };

    if (!logo) {
      logo = '';
    }

    options.headers['Accept'] = undefined;
    return HttpClient.put(`${ENDPOINT}solution-settings/logo`, logo, options)
      .map(prepareLogoResponse);
  }
}
