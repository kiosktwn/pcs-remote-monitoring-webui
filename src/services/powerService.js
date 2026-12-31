// Copyright (c) Microsoft. All rights reserved.

import Config from 'app.config';
import { HttpClient } from './httpClient';
import {
  toPowerCommandModel,
  toPowerCommandResponseModel,
  toPowerStateModel
} from './models';

const ENDPOINT = Config.serviceUrls.power;

/** Contains methods for calling the OpenBMC power-control service */
export class PowerService {

  /** Returns the current power state, online flag and latest command for a device */
  static getDeviceState(deviceId) {
    return HttpClient.get(`${ENDPOINT}devices/${encodeURIComponent(deviceId)}`)
      .map(toPowerStateModel);
  }

  /** Requests a power action. The commandId makes retries idempotent. */
  static sendPowerCommand(deviceId, action, commandId) {
    return HttpClient.post(
      `${ENDPOINT}devices/${encodeURIComponent(deviceId)}/power`,
      { action, commandId }
    ).map(toPowerCommandModel);
  }

  /** Returns the current status of a previously submitted command */
  static getCommand(deviceId, commandId) {
    return HttpClient.get(
      `${ENDPOINT}devices/${encodeURIComponent(deviceId)}/commands/${encodeURIComponent(commandId)}`
    ).map(toPowerCommandResponseModel);
  }

}
