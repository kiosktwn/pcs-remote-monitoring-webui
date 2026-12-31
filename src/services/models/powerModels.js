// Copyright (c) Microsoft. All rights reserved.

import { camelCaseReshape } from 'utilities';

export const toPowerCommandModel = (command = {}) => camelCaseReshape(command, {
  'commandId': 'commandId',
  'deviceId': 'deviceId',
  'action': 'action',
  'requester': 'requester',
  'status': 'status',
  'message': 'message',
  'currentPowerState': 'currentPowerState',
  'sentAt': 'sentAt',
  'updatedAt': 'updatedAt',
  'timedOut': 'timedOut'
});

export const toPowerStateModel = (response = {}) => {
  const model = camelCaseReshape(response, {
    'deviceId': 'deviceId',
    'online': 'online',
    'powerState': 'powerState',
    'lastHeartbeatAt': 'lastHeartbeatAt',
    'command.commandId': 'command.commandId',
    'command.deviceId': 'command.deviceId',
    'command.action': 'command.action',
    'command.requester': 'command.requester',
    'command.status': 'command.status',
    'command.message': 'command.message',
    'command.currentPowerState': 'command.currentPowerState',
    'command.sentAt': 'command.sentAt',
    'command.updatedAt': 'command.updatedAt',
    'command.timedOut': 'command.timedOut'
  });
  return {
    ...model,
    online: model.online === true,
    powerState: model.powerState || 'Unknown',
    command: model.command && model.command.commandId
      ? model.command
      : undefined
  };
};

export const toPowerCommandResponseModel = (response = {}) => {
  const command = camelCaseReshape(response && response.command ? response.command : {}, {
    'commandId': 'commandId',
    'deviceId': 'deviceId',
    'action': 'action',
    'requester': 'requester',
    'status': 'status',
    'message': 'message',
    'currentPowerState': 'currentPowerState',
    'sentAt': 'sentAt',
    'updatedAt': 'updatedAt',
    'timedOut': 'timedOut'
  });
  return command.commandId ? command : undefined;
};
