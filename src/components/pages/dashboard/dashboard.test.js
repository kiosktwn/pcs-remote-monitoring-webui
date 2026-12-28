// Copyright (c) Microsoft. All rights reserved.

import React from 'react';
import { shallow } from 'enzyme';

import { Dashboard } from './dashboard';

describe('Dashboard Component', () => {
  it('Renders without crashing', () => {

    const fakeProps = {
      googleMapsKey: '',
      googleMapsKeyError: undefined,
      googleMapsKeyIsPending: false,
      devices: {},
      devicesError: undefined,
      devicesIsPending: false,
      rules: {},
      rulesError: undefined,
      rulesIsPending: false,
      fetchRules: () => {},
      t: () => {}
    };

    const wrapper = shallow(
      <Dashboard {...fakeProps} />
    );
  });
});
