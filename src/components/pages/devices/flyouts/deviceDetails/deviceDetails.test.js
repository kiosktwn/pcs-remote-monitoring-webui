// Copyright (c) Microsoft. All rights reserved.

import React from 'react';
import { shallow } from 'enzyme';

import { DeviceDetails } from './deviceDetails';
import { OpenBmcPowerControl } from './openBmcPowerControl';

const createDevice = (type) => ({
  id: 'rms-poc-device-1',
  type,
  connected: true,
  methods: [],
  tags: {},
  properties: {}
});

const createProps = (device) => ({
  device,
  rules: [],
  rulesLastUpdated: '2026-01-01T00:00:00.000Z',
  isRulesPending: false,
  theme: 'dark',
  t: key => key,
  onClose: () => {},
  fetchRules: () => {}
});

describe('DeviceDetails OpenBMC power control', () => {
  it('shows power controls for OpenBMC devices', () => {
    const wrapper = shallow(
      <DeviceDetails {...createProps(createDevice('OpenBMC'))} />,
      { disableLifecycleMethods: true }
    );

    const powerControl = wrapper.find(OpenBmcPowerControl);
    expect(powerControl.length).toBe(1);
    expect(powerControl.prop('deviceId')).toBe('rms-poc-device-1');
  });

  it('matches the OpenBMC device type case-insensitively', () => {
    const wrapper = shallow(
      <DeviceDetails {...createProps(createDevice('openbmc'))} />,
      { disableLifecycleMethods: true }
    );

    expect(wrapper.find(OpenBmcPowerControl).length).toBe(1);
  });

  it('does not show power controls for other device types', () => {
    const wrapper = shallow(
      <DeviceDetails {...createProps(createDevice('Chiller'))} />,
      { disableLifecycleMethods: true }
    );

    expect(wrapper.find(OpenBmcPowerControl).length).toBe(0);
  });
});
