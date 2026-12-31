// Copyright (c) Microsoft. All rights reserved.

import { vi } from 'vitest';
import { Observable } from 'rxjs';
import Config from 'app.config';
import { HttpClient } from './httpClient';
import { PowerService } from './powerService';
import { toPowerStateModel, toPowerCommandResponseModel } from './models';

describe('PowerService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads device power state and maps the latest command', () => {
    const response = {
      deviceId: 'rms-poc-openbmc-test',
      online: true,
      powerState: 'On',
      lastHeartbeatAt: '2026-01-01T00:00:00.000Z',
      command: {
        commandId: 'cmd-1',
        deviceId: 'rms-poc-openbmc-test',
        action: 'on',
        requester: 'portal-user',
        status: 'Completed',
        message: 'Power on completed',
        currentPowerState: 'On',
        sentAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:05.000Z',
        timedOut: false
      }
    };
    const getSpy = vi.spyOn(HttpClient, 'get').mockReturnValue(Observable.of(response));

    let result;
    PowerService.getDeviceState('rms-poc-openbmc-test').subscribe(state => { result = state; });

    expect(getSpy).toHaveBeenCalledWith(`${Config.serviceUrls.power}devices/rms-poc-openbmc-test`);
    expect(result.deviceId).toBe('rms-poc-openbmc-test');
    expect(result.online).toBe(true);
    expect(result.powerState).toBe('On');
    expect(result.command.commandId).toBe('cmd-1');
    expect(result.command.status).toBe('Completed');
    expect(result.command.timedOut).toBe(false);
  });

  it('treats a state response without a command as having no command', () => {
    vi.spyOn(HttpClient, 'get').mockReturnValue(Observable.of({
      deviceId: 'rms-poc-openbmc-test',
      online: false,
      powerState: 'Unknown'
    }));

    let result;
    PowerService.getDeviceState('rms-poc-openbmc-test').subscribe(state => { result = state; });

    expect(result.online).toBe(false);
    expect(result.powerState).toBe('Unknown');
    expect(result.command).toBeUndefined();
  });

  it('posts a power action with the caller supplied command id', () => {
    const postSpy = vi.spyOn(HttpClient, 'post').mockReturnValue(Observable.of({
      deviceId: 'rms-poc-openbmc-test',
      commandId: 'cmd-2',
      action: 'off',
      status: 'SENT'
    }));

    let result;
    PowerService.sendPowerCommand('rms-poc-openbmc-test', 'off', 'cmd-2')
      .subscribe(command => { result = command; });

    expect(postSpy).toHaveBeenCalledWith(
      `${Config.serviceUrls.power}devices/rms-poc-openbmc-test/power`,
      { action: 'off', commandId: 'cmd-2' }
    );
    expect(result.commandId).toBe('cmd-2');
    expect(result.action).toBe('off');
    expect(result.status).toBe('SENT');
  });

  it('loads a single command status', () => {
    const getSpy = vi.spyOn(HttpClient, 'get').mockReturnValue(Observable.of({
      deviceId: 'rms-poc-openbmc-test',
      command: {
        commandId: 'cmd-3',
        deviceId: 'rms-poc-openbmc-test',
        action: 'on',
        status: 'InProcess',
        currentPowerState: 'On'
      }
    }));

    let result;
    PowerService.getCommand('rms-poc-openbmc-test', 'cmd-3').subscribe(command => { result = command; });

    expect(getSpy).toHaveBeenCalledWith(
      `${Config.serviceUrls.power}devices/rms-poc-openbmc-test/commands/cmd-3`
    );
    expect(result.commandId).toBe('cmd-3');
    expect(result.status).toBe('InProcess');
  });

  it('maps missing command responses safely', () => {
    expect(toPowerCommandResponseModel({})).toBeUndefined();
    expect(toPowerCommandResponseModel(undefined)).toBeUndefined();
    expect(toPowerStateModel({}).powerState).toBe('Unknown');
  });
});
