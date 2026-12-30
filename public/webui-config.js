// Copyright (c) Microsoft. All rights reserved.

// This file is rewritten during the deployment.
// Values can be changed for development purpose.
// The file is public, so don't expect secrets here.

// Auth is disabled here only for local development convenience.
// Never deploy a production portal with authEnabled set to false.
var DeploymentConfig = {
  authEnabled: false,
  authType: 'cognito',
  cognito: {
    region: 'ap-southeast-1',
    userPoolId: '',
    clientId: '',
    hostedUiDomain: '',
    apiBaseUrl: '',
    redirectUri: 'http://localhost:3000/callback',
    logoutUri: 'http://localhost:3000/'
  }
};
