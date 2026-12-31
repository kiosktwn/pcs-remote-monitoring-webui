// Copyright (c) Microsoft. All rights reserved.

import React, { Component } from 'react';
import moment from 'moment';
import uuid from 'uuid/v4';

import { PowerService } from 'services';
import { Btn, ErrorMsg, SectionDesc } from 'components/shared';
import Flyout from 'components/shared/flyout';

import './openBmcPowerControl.css';

const Section = Flyout.Section;
const TERMINAL_STATUSES = ['Completed', 'Failed', 'TIMEOUT'];
const ACTIVE_STATUSES = ['PENDING', 'SENT', 'InProcess'];
const STATUS_TRANSLATION_KEYS = {
  PENDING: 'statusPending',
  SENT: 'statusSent',
  InProcess: 'statusInProcess',
  Completed: 'statusCompleted',
  Failed: 'statusFailed',
  TIMEOUT: 'statusTimeout'
};

const isTerminalStatus = status => TERMINAL_STATUSES.indexOf(status) !== -1;
const isActiveStatus = status => ACTIVE_STATUSES.indexOf(status) !== -1;

export class OpenBmcPowerControl extends Component {
  constructor(props) {
    super(props);

    this.state = {
      powerState: undefined,
      online: false,
      lastHeartbeatAt: undefined,
      command: undefined,
      isStatePending: true,
      stateError: undefined,
      confirmAction: undefined,
      isSubmitting: false,
      submitError: undefined
    };

    this._isMounted = false;
    this._activeCommandId = undefined;
    this._pollTimer = undefined;
    this._stateSubscription = undefined;
    this._submitSubscription = undefined;
    this._commandSubscription = undefined;
  }

  componentDidMount() {
    this._isMounted = true;
    this.loadState(this.props.deviceId);
  }

  componentWillReceiveProps(nextProps) {
    if ((this.props.deviceId || '') !== (nextProps.deviceId || '')) {
      this.resetSubscriptions();
      this.setState({
        powerState: undefined,
        online: false,
        lastHeartbeatAt: undefined,
        command: undefined,
        isStatePending: true,
        stateError: undefined,
        confirmAction: undefined,
        isSubmitting: false,
        submitError: undefined
      });
      this.loadState(nextProps.deviceId);
    }
  }

  componentWillUnmount() {
    this._isMounted = false;
    this.resetSubscriptions();
  }

  resetSubscriptions() {
    this.stopPolling();
    if (this._stateSubscription) {
      this._stateSubscription.unsubscribe();
      this._stateSubscription = undefined;
    }
    if (this._submitSubscription) {
      this._submitSubscription.unsubscribe();
      this._submitSubscription = undefined;
    }
  }

  stopPolling() {
    if (this._pollTimer) {
      clearTimeout(this._pollTimer);
      this._pollTimer = undefined;
    }
    if (this._commandSubscription) {
      this._commandSubscription.unsubscribe();
      this._commandSubscription = undefined;
    }
    this._activeCommandId = undefined;
  }

  setStateIfMounted(newState, callback) {
    if (this._isMounted) {
      this.setState(newState, callback);
    }
  }

  getErrorMessage(error) {
    const { t } = this.props;
    const response = error && error.ajaxError && error.ajaxError.response;
    if (response && response.error && response.error.message) {
      return response.error.message;
    }
    if (response && response.error && response.error.code) {
      return response.error.code;
    }
    if (error && typeof error.message === 'string' && error.message.indexOf('errorCode.') === 0) {
      const key = error.message.replace('errorCode.', '');
      const translated = t(`errorCode.${key}`, { message: '' });
      if (translated) return translated;
    }
    if (error && error.status === 403) {
      return t('devices.flyouts.details.power.errors.forbidden');
    }
    if (error && error.status === 404) {
      return t('devices.flyouts.details.power.errors.notFound');
    }
    return t('devices.flyouts.details.power.errors.requestFailed');
  }

  loadState(deviceId = this.props.deviceId) {
    if (this._stateSubscription) {
      this._stateSubscription.unsubscribe();
      this._stateSubscription = undefined;
    }
    if (!deviceId) {
      this.setStateIfMounted({
        isStatePending: false,
        stateError: this.props.t('devices.flyouts.details.power.errors.noDeviceId')
      });
      return;
    }
    this.setStateIfMounted({ isStatePending: true, stateError: undefined });
    this._stateSubscription = PowerService.getDeviceState(deviceId).subscribe(
      state => {
        this._stateSubscription = undefined;
        this.setStateIfMounted({
          powerState: state.powerState,
          online: state.online,
          lastHeartbeatAt: state.lastHeartbeatAt,
          command: state.command,
          isStatePending: false,
          stateError: undefined
        }, () => {
          if (state.command && isActiveStatus(state.command.status) && !this._activeCommandId) {
            this.startPolling(state.command.commandId);
          }
        });
      },
      error => {
        this._stateSubscription = undefined;
        this.setStateIfMounted({
          isStatePending: false,
          stateError: this.getErrorMessage(error)
        });
      }
    );
  }

  startPolling(commandId) {
    if (!commandId) return;
    this.stopPolling();
    this._activeCommandId = commandId;
    const deviceId = this.props.deviceId;
    const deadline = Date.now() + this.props.pollTimeoutMs;

    const poll = () => {
      if (!this._isMounted || this._activeCommandId !== commandId) return;
      if (Date.now() >= deadline) {
        this.stopPolling();
        this.setStateIfMounted({
          submitError: this.props.t('devices.flyouts.details.power.pollTimeout')
        });
        return;
      }
      this._commandSubscription = PowerService.getCommand(deviceId, commandId).subscribe(
        command => {
          this._commandSubscription = undefined;
          if (!this._isMounted || this._activeCommandId !== commandId) return;
          if (command) {
            this.setStateIfMounted({ command });
            if (isTerminalStatus(command.status)) {
              this.stopPolling();
              this.loadState(deviceId);
              return;
            }
          }
          if (this._activeCommandId === commandId) {
            this._pollTimer = setTimeout(poll, this.props.pollIntervalMs);
          }
        },
        error => {
          this._commandSubscription = undefined;
          if (!this._isMounted || this._activeCommandId !== commandId) return;
          this.stopPolling();
          this.setStateIfMounted({ submitError: this.getErrorMessage(error) });
        }
      );
    };

    this._pollTimer = setTimeout(poll, this.props.pollIntervalMs);
  }

  handleAskAction = (action) => {
    if (this.state.isSubmitting || this.state.confirmAction) return;
    this.setState({ confirmAction: action, submitError: undefined });
  }

  handleCancel = () => {
    this.setState({ confirmAction: undefined });
  }

  handleRefresh = () => {
    this.loadState(this.props.deviceId);
  }

  handleConfirm = () => {
    const action = this.state.confirmAction;
    const deviceId = this.props.deviceId;
    if (!action || this.state.isSubmitting || !deviceId) return;

    const commandId = uuid();
    this.stopPolling();
    if (this._submitSubscription) {
      this._submitSubscription.unsubscribe();
      this._submitSubscription = undefined;
    }
    this.setStateIfMounted({
      isSubmitting: true,
      confirmAction: undefined,
      submitError: undefined,
      command: { commandId, action, status: 'SENT' }
    });

    this._submitSubscription = PowerService.sendPowerCommand(deviceId, action, commandId).subscribe(
      command => {
        this._submitSubscription = undefined;
        if (!this._isMounted) return;
        this.setStateIfMounted({
          isSubmitting: false,
          command: command || { commandId, action, status: 'SENT' }
        }, () => this.startPolling(commandId));
      },
      error => {
        this._submitSubscription = undefined;
        if (!this._isMounted) return;
        this.setStateIfMounted({
          isSubmitting: false,
          command: undefined,
          submitError: this.getErrorMessage(error)
        });
      }
    );
  }

  formatTimestamp(value) {
    if (!value) return this.props.t('devices.flyouts.details.power.none');
    const parsed = moment(value);
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : String(value);
  }

  getPowerStateLabel(powerState) {
    const { t } = this.props;
    const value = String(powerState || '').toLowerCase();
    if (value === 'on') return t('devices.flyouts.details.power.stateOn');
    if (value === 'off') return t('devices.flyouts.details.power.stateOff');
    return t('devices.flyouts.details.power.stateUnknown');
  }

  getStatusLabel(status) {
    const { t } = this.props;
    const key = STATUS_TRANSLATION_KEYS[status];
    if (key) return t(`devices.flyouts.details.power.${key}`);
    return status || t('devices.flyouts.details.power.statusUnknown');
  }

  renderCommand() {
    const { t } = this.props;
    const { command } = this.state;
    if (!command) {
      return <div className="power-no-command">{t('devices.flyouts.details.power.noCommand')}</div>;
    }
    const actionLabel = command.action === 'off'
      ? t('devices.flyouts.details.power.powerOff')
      : t('devices.flyouts.details.power.powerOn');
    const status = command.status || 'PENDING';
    const statusClass = isTerminalStatus(status)
      ? (status === 'Completed' ? 'power-status-completed' : 'power-status-failed')
      : 'power-status-active';
    return (
      <div className="power-command-details">
        <div className="power-command-row">
          <span className="power-label">{t('devices.flyouts.details.power.latestCommand')}</span>
          <span className="power-value">{actionLabel}</span>
        </div>
        <div className="power-command-row">
          <span className="power-label">{t('devices.flyouts.details.power.commandStatus')}</span>
          <span className={`power-value power-status ${statusClass}`}>{this.getStatusLabel(status)}</span>
        </div>
        {
          command.message &&
          <div className="power-command-message">{command.message}</div>
        }
      </div>
    );
  }

  render() {
    const { t } = this.props;
    const {
      powerState,
      online,
      lastHeartbeatAt,
      isStatePending,
      stateError,
      confirmAction,
      isSubmitting,
      submitError
    } = this.state;
    const hasPendingState = isStatePending && !powerState;
    const commandActive = this.state.command && isActiveStatus(this.state.command.status);
    const controlsDisabled = isSubmitting || commandActive || !!this.state.confirmAction;
    const confirmText = confirmAction === 'off'
      ? t('devices.flyouts.details.power.confirmOff')
      : t('devices.flyouts.details.power.confirmOn');

    return (
      <Section.Container>
        <Section.Header>{t('devices.flyouts.details.power.title')}</Section.Header>
        <Section.Content>
          <div className="openbmc-power-control">
            <div className="power-toolbar">
              <SectionDesc>{t('devices.flyouts.details.power.description')}</SectionDesc>
              <Btn
                className="power-refresh-btn"
                onClick={this.handleRefresh}
                disabled={hasPendingState || isSubmitting}
              >
                {t('devices.flyouts.details.power.refresh')}
              </Btn>
            </div>

            {
              stateError &&
              <ErrorMsg>{stateError}</ErrorMsg>
            }

            {
              hasPendingState &&
              <div className="power-loading">{t('devices.flyouts.details.power.loading')}</div>
            }

            {
              !hasPendingState && !stateError &&
              <div className="power-state">
                <div className="power-state-row">
                  <span className="power-label">{t('devices.flyouts.details.power.state')}</span>
                  <span className="power-value">{this.getPowerStateLabel(powerState)}</span>
                </div>
                <div className="power-state-row">
                  <span className="power-label">{t('devices.flyouts.details.power.connection')}</span>
                  <span className={`power-value ${online ? 'power-online' : 'power-offline'}`}>
                    {online
                      ? t('devices.flyouts.details.power.online')
                      : t('devices.flyouts.details.power.offline')}
                  </span>
                </div>
                <div className="power-state-row">
                  <span className="power-label">{t('devices.flyouts.details.power.lastHeartbeat')}</span>
                  <span className="power-value">{this.formatTimestamp(lastHeartbeatAt)}</span>
                </div>
              </div>
            }

            {
              !online && !stateError && !hasPendingState &&
              <div className="power-offline-hint">{t('devices.flyouts.details.power.offlineHint')}</div>
            }

            {
              submitError &&
              <ErrorMsg>{submitError}</ErrorMsg>
            }

            {
              confirmAction &&
              <div className="power-confirm">
                <div className="power-confirm-text">{confirmText}</div>
                <div className="power-actions">
                  <Btn
                    className="power-confirm-btn"
                    primary
                    onClick={this.handleConfirm}
                    disabled={isSubmitting}
                  >
                    {t('devices.flyouts.details.power.confirm')}
                  </Btn>
                  <Btn
                    className="power-cancel-btn"
                    onClick={this.handleCancel}
                    disabled={isSubmitting}
                  >
                    {t('devices.flyouts.details.power.cancel')}
                  </Btn>
                </div>
              </div>
            }

            {
              !confirmAction &&
              <div className="power-actions">
                <Btn
                  className="power-on-btn"
                  primary
                  onClick={() => this.handleAskAction('on')}
                  disabled={controlsDisabled}
                >
                  {t('devices.flyouts.details.power.powerOn')}
                </Btn>
                <Btn
                  className="power-off-btn"
                  onClick={() => this.handleAskAction('off')}
                  disabled={controlsDisabled}
                >
                  {t('devices.flyouts.details.power.powerOff')}
                </Btn>
              </div>
            }

            {
              isSubmitting &&
              <div className="power-submitting">{t('devices.flyouts.details.power.submitting')}</div>
            }

            <div className="power-command">
              {this.renderCommand()}
            </div>
          </div>
        </Section.Content>
      </Section.Container>
    );
  }
}

OpenBmcPowerControl.defaultProps = {
  pollIntervalMs: 2000,
  pollTimeoutMs: 25000
};

export default OpenBmcPowerControl;
