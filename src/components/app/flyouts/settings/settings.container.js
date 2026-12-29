// Copyright (c) Microsoft. All rights reserved.

import { connect } from 'react-redux';
import { translate } from 'react-i18next';
import {
  redux as appRedux,
  getTheme,
  getVersion,
  getLogo,
  isDefaultLogo,
  getName,
  setLogoError,
  setLogoPendingStatus
} from 'store/reducers/appReducer';
import { Settings } from './settings';
import { epics as appEpics } from 'store/reducers/appReducer';

const mapStateToProps = state => ({
  theme: getTheme(state),
  version: getVersion(state),
  logo: getLogo(state),
  name: getName(state),
  isDefaultLogo: isDefaultLogo(state),
  setLogoPending: setLogoPendingStatus(state),
  setLogoError: setLogoError(state)
});

const mapDispatchToProps = dispatch => ({
  changeTheme: theme => dispatch(appRedux.actions.changeTheme(theme)),
  updateLogo: (logo, headers) => dispatch(appEpics.actions.updateLogo({logo, headers}))
});

export const SettingsContainer = translate()(connect(mapStateToProps, mapDispatchToProps)(Settings));
