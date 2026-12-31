// Copyright (c) Microsoft. All rights reserved.

import { vi } from 'vitest';
import React from 'react';
import { mount } from 'enzyme';
import { Observable } from 'rxjs';

import { PowerService } from 'services';
import { OpenBmcPowerControl } from './openBmcPowerControl';

const DEVICE_ID = 'rms-poc-openbmc-test';
const messages = {
  'devices.flyouts.details.power.title': 'Power Control',
  'devices.flyouts.details.power.description': 'Remote power control for this OpenBMC device',
  'devices.flyouts.details.power.loading': 'Loading power state...',
  'devices.flyouts.details.power.state': 'Power state',
  'devices.flyouts.details.power.connection': 'Device connection',
  'devices.flyouts.details.power.online': 'Online',
  'devices.flyouts.details.power.offline': 'Offline',
  'devices.flyouts.details.power.lastHeartbeat': 'Last heartbeat',
  'devices.flyouts.details.power.none': 'None',
  'devices.flyouts.details.power.refresh': 'Refresh',
  'devices.flyouts.details.power.powerOn': 'Power On',
  'devices.flyouts.details.power.powerOff': 'Power Off',
  'devices.flyouts.details.power.confirmOn': 'Send a Power On command to this device?',
  'devices.flyouts.details.power.confirmOff': 'Send a Power Off command to this device?',
  'devices.flyouts.details.power.confirm': 'Confirm',
  'devices.flyouts.details.power.cancel': 'Cancel',
  'devices.flyouts.details.power.submitting': 'Sending power command...',
  'devices.flyouts.details.power.latestCommand': 'Latest command',
  'devices.flyouts.details.power.commandStatus': 'Command status',
  'devices.flyouts.details.power.noCommand': 'No power commands have been sent for this device.',
  'devices.flyouts.details.power.offlineHint': 'Device is offline. Commands may time out until the OpenBMC sidecar reconnects.',
  'devices.flyouts.details.power.stateOn': 'On',
  'devices.flyouts.details.power.stateOff': 'Off',
  'devices.flyouts.details.power.stateUnknown': 'Unknown',
  'devices.flyouts.details.power.statusPending': 'Pending',
  'devices.flyouts.details.power.statusSent': 'Command sent',
  'devices.flyouts.details.power.statusInProcess': 'In progress',
  'devices.flyouts.details.power.statusCompleted': 'Completed',
  'devices.flyouts.details.power.statusFailed': 'Failed',
  'devices.flyouts.details.power.statusTimeout': 'Timed out',
  'devices.flyouts.details.power.statusUnknown': 'Unknown',
  'devices.flyouts.details.power.pollTimeout': 'Timed out waiting for the device to confirm the command.',
  'devices.flyouts.details.power.errors.requestFailed': 'Power request failed.',
  'devices.flyouts.details.power.errors.forbidden': 'You are not authorized to control power for this device.',
  'devices.flyouts.details.power.errors.notFound': 'The power control endpoint was not found.',
  'devices.flyouts.details.power.errors.noDeviceId': 'Device identifier is unavailable.',
  'errorCode.notAuthorized': 'You are not authorized to call the service.'
};
const t = key => messages[key] || key;

describe('OpenBmcPowerControl', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows power state, connection and heartbeat when online', () => {
    vi.spyOn(PowerService, 'getDeviceState').mockReturnValue(Observable.of({
      deviceId: DEVICE_ID,
      online: true,
      powerState: 'On',
      lastHeartbeatAt: '2026-01-01T00:00:00.000Z',
      command: undefined
    }));

    const wrapper = mount(<OpenBmcPowerControl deviceId={DEVICE_ID} t={t} />);
    wrapper.update();

    expect(wrapper.find('.openbmc-power-control').exists()).toBe(true);
    expect(wrapper.text()).toContain('Power Control');
    expect(wrapper.text()).toContain('On');
    expect(wrapper.find('.power-online').text()).toBe('Online');
    expect(wrapper.text()).toContain('No power commands have been sent for this device.');
    expect(wrapper.find('.power-offline-hint').exists()).toBe(false);
    wrapper.unmount();
  });

  it('requires confirmation and submits a command with a stable command id', () => {
    vi.spyOn(PowerService, 'getDeviceState').mockReturnValue(Observable.of({
      deviceId: DEVICE_ID,
      online: false,
      powerState: 'Unknown'
    }));
    const sendSpy = vi.spyOn(PowerService, 'sendPowerCommand')
      .mockImplementation((deviceId, action, commandId) => Observable.of({
        deviceId,
        commandId,
        action,
        status: 'SENT'
      }));
    const getCommandSpy = vi.spyOn(PowerService, 'getCommand');

    const wrapper = mount(
      <OpenBmcPowerControl deviceId={DEVICE_ID} t={t} pollIntervalMs={60000} />
    );
    wrapper.update();

    expect(wrapper.find('.power-offline-hint').exists()).toBe(true);

    wrapper.find('button.power-on-btn').simulate('click');
    wrapper.update();
    expect(sendSpy).not.toHaveBeenCalled();
    expect(wrapper.find('.power-confirm-text').text())
      .toBe('Send a Power On command to this device?');

    wrapper.find('button.power-cancel-btn').simulate('click');
    wrapper.update();
    expect(wrapper.find('.power-confirm').exists()).toBe(false);
    expect(sendSpy).not.toHaveBeenCalled();

    wrapper.find('button.power-on-btn').simulate('click');
    wrapper.update();
    wrapper.find('button.power-confirm-btn').simulate('click');
    wrapper.update();

    expect(sendSpy).toHaveBeenCalledTimes(1);
    const [deviceId, action, commandId] = sendSpy.mock.calls[0];
    expect(deviceId).toBe(DEVICE_ID);
    expect(action).toBe('on');
    expect(commandId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(wrapper.text()).toContain('Command sent');
    expect(getCommandSpy).not.toHaveBeenCalled();

    wrapper.unmount();
    expect(getCommandSpy).not.toHaveBeenCalled();
  });

  it('shows the backend error message when a command is rejected', () => {
    vi.spyOn(PowerService, 'getDeviceState').mockReturnValue(Observable.of({
      deviceId: DEVICE_ID,
      online: true,
      powerState: 'Unknown'
    }));
    vi.spyOn(PowerService, 'sendPowerCommand').mockReturnValue(Observable.throw({
      status: 403,
      message: 'errorCode.notAuthorized',
      ajaxError: {
        status: 403,
        response: {
          error: { code: 'FORBIDDEN', message: 'Device is not an OpenBMC device' }
        }
      }
    }));

    const wrapper = mount(<OpenBmcPowerControl deviceId={DEVICE_ID} t={t} />);
    wrapper.update();
    wrapper.find('button.power-off-btn').simulate('click');
    wrapper.update();
    expect(wrapper.find('.power-confirm-text').text())
      .toBe('Send a Power Off command to this device?');
    wrapper.find('button.power-confirm-btn').simulate('click');
    wrapper.update();

    expect(wrapper.text()).toContain('Device is not an OpenBMC device');
    wrapper.unmount();
  });

  it('polls command status until completion and refreshes device state', () => {
    vi.useFakeTimers();
    const getStateSpy = vi.spyOn(PowerService, 'getDeviceState')
      .mockReturnValueOnce(Observable.of({
        deviceId: DEVICE_ID,
        online: true,
        powerState: 'Off'
      }))
      .mockReturnValue(Observable.of({
        deviceId: DEVICE_ID,
        online: true,
        powerState: 'On',
        command: {
          commandId: 'cmd-1',
          action: 'on',
          status: 'Completed',
          message: 'Power on completed'
        }
      }));
    vi.spyOn(PowerService, 'sendPowerCommand')
      .mockImplementation((deviceId, action, commandId) => Observable.of({
        deviceId,
        commandId,
        action,
        status: 'SENT'
      }));
    const getCommandSpy = vi.spyOn(PowerService, 'getCommand')
      .mockReturnValue(Observable.of({
        commandId: 'cmd-1',
        action: 'on',
        status: 'InProcess',
        currentPowerState: 'Unknown'
      }));

    const wrapper = mount(
      <OpenBmcPowerControl
        deviceId={DEVICE_ID}
        t={t}
        pollIntervalMs={1000}
        pollTimeoutMs={30000}
      />
    );
    wrapper.update();
    wrapper.find('button.power-on-btn').simulate('click');
    wrapper.update();
    wrapper.find('button.power-confirm-btn').simulate('click');
    wrapper.update();

    expect(getCommandSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    wrapper.update();
    expect(getCommandSpy).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain('In progress');

    getCommandSpy.mockReturnValue(Observable.of({
      commandId: 'cmd-1',
      action: 'on',
      status: 'Completed',
      currentPowerState: 'On',
      message: 'Power on completed'
    }));
    vi.advanceTimersByTime(1000);
    wrapper.update();

    expect(wrapper.text()).toContain('Completed');
    expect(wrapper.text()).toContain('Power on completed');
    expect(getStateSpy).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('On');

    const callsAfterCompletion = getCommandSpy.mock.calls.length;
    vi.advanceTimersByTime(5000);
    expect(getCommandSpy.mock.calls.length).toBe(callsAfterCompletion);
    wrapper.unmount();
  });

  it('stops polling when unmounted', () => {
    vi.useFakeTimers();
    vi.spyOn(PowerService, 'getDeviceState').mockReturnValue(Observable.of({
      deviceId: DEVICE_ID,
      online: true,
      powerState: 'Off'
    }));
    vi.spyOn(PowerService, 'sendPowerCommand')
      .mockImplementation((deviceId, action, commandId) => Observable.of({
        deviceId,
        commandId,
        action,
        status: 'SENT'
      }));
    const getCommandSpy = vi.spyOn(PowerService, 'getCommand');

    const wrapper = mount(
      <OpenBmcPowerControl deviceId={DEVICE_ID} t={t} pollIntervalMs={500} />
    );
    wrapper.update();
    wrapper.find('button.power-on-btn').simulate('click');
    wrapper.update();
    wrapper.find('button.power-confirm-btn').simulate('click');
    wrapper.update();
    wrapper.unmount();

    vi.advanceTimersByTime(5000);
    expect(getCommandSpy).not.toHaveBeenCalled();
  });

  it('uses the production poll interval and client deadline defaults', () => {
    vi.useFakeTimers();
    vi.spyOn(PowerService, 'getDeviceState').mockReturnValue(Observable.of({
      deviceId: DEVICE_ID,
      online: true,
      powerState: 'Off'
    }));
    vi.spyOn(PowerService, 'sendPowerCommand')
      .mockImplementation((deviceId, action, commandId) => Observable.of({
        deviceId,
        commandId,
        action,
        status: 'SENT'
      }));
    const getCommandSpy = vi.spyOn(PowerService, 'getCommand')
      .mockReturnValue(Observable.of({
        commandId: 'cmd-default',
        action: 'on',
        status: 'InProcess',
        currentPowerState: 'Off'
      }));

    const wrapper = mount(<OpenBmcPowerControl deviceId={DEVICE_ID} t={t} />);
    wrapper.update();
    wrapper.find('button.power-on-btn').simulate('click');
    wrapper.update();
    wrapper.find('button.power-confirm-btn').simulate('click');
    wrapper.update();

    expect(getCommandSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1999);
    expect(getCommandSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(getCommandSpy).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(22000);
    expect(getCommandSpy).toHaveBeenCalledTimes(12);
    vi.advanceTimersByTime(2000);
    expect(getCommandSpy).toHaveBeenCalledTimes(12);
    expect(wrapper.text())
      .toContain('Timed out waiting for the device to confirm the command.');
    wrapper.unmount();
  });
});
