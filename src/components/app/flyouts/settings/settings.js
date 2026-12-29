// Copyright (c) Microsoft. All rights reserved.

import React from 'react';

import Flyout from 'components/shared/flyout';
import { Btn, Indicator } from 'components/shared';
import { svgs, LinkedComponent } from 'utilities';
import ApplicationSettings from 'components/app/flyouts/settings/applicationSettings';

import './settings.css';

const Section = Flyout.Section;

export class Settings extends LinkedComponent {

  constructor(props) {
    super(props);

    this.state = {
      logoFile: undefined,
      applicationName: '',
      loading: false,
      madeLogoUpdate: false
    };

    this.applicationName = this.linkTo('applicationName')
      .map(value => value.length === 0 ? undefined : value);
  }

  componentWillReceiveProps({ setLogoPending, setLogoError }) {
    const { madeLogoUpdate } = this.state;
    if (madeLogoUpdate && !setLogoPending && !setLogoError) {
      this.props.onClose();
    }
  }

  onChange = ({ target }) => {
    const { name, value } = target;
    this.setState({ [name]: value });
  };

  apply = (event) => {
    const { logoFile, applicationName } = this.state;
    if (logoFile || applicationName) {
      var headers = {};
      if (applicationName) {
        headers.name = applicationName
      }
      if (logoFile) {
        headers['Content-Type'] = logoFile.type;
      } else {
        headers['Content-Type'] = "text/plain";
      }
      this.props.updateLogo(logoFile, headers);
      this.setState({
        madeLogoUpdate: true
      });
    }
    event.preventDefault();
  };

  onUpload = (file) => {
    this.setState({
      logoFile: file
    });
  };

  render() {
    const { t, onClose, theme, changeTheme, version, setLogoError } = this.props;
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    const { loading, logoFile, applicationName, madeLogoUpdate } = this.state;
    const hasChanged = logoFile !== undefined || applicationName !== '';

    return (

      <form onSubmit={this.apply}>
        <Flyout.Container>
          <Flyout.Header>
            <Flyout.Title>{t('settingsFlyout.title')}</Flyout.Title>
            <Flyout.CloseBtn onClick={onClose} />
          </Flyout.Header>
          <Flyout.Content className="settings-workflow-container">
            <Section.Container collapsable={false} className="app-version">
              <Section.Header>{t('settingsFlyout.version', { version })}</Section.Header>
            </Section.Container>
            <Section.Container>
              <Section.Header>{t('settingsFlyout.theme')}</Section.Header>
              <Section.Content>
                {t('settingsFlyout.changeTheme')}
                <button onClick={() => changeTheme(nextTheme)} className="toggle-theme-btn">
                  {t('settingsFlyout.switchTheme', { nextTheme })}
                </button>
              </Section.Content>
            </Section.Container>
            <ApplicationSettings onUpload={this.onUpload} applicationNameLink={this.applicationName} {...this.props} />
            {
              (madeLogoUpdate && setLogoError) &&
              <div className="set-logo-error">
                {t('settingsFlyout.setLogoError')}
              </div>
            }
            <div className="btn-container">
              {
                !loading && hasChanged &&
                <Btn type="submit" className="apply-button">{t('settingsFlyout.apply')}</Btn>
              }
              <Btn svg={svgs.x} onClick={onClose} className="close-button">{hasChanged ? t('settingsFlyout.cancel') : t('settingsFlyout.close')}</Btn>
              {loading && <Indicator size='small' />}
            </div>
          </Flyout.Content>
        </Flyout.Container>
      </form>
    );
  }
}
