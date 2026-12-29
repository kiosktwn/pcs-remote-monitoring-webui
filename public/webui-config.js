// Copyright (c) Microsoft. All rights reserved.

// This file is rewritten during the deployment.
// Values can be changed for development purpose.
// The file is public, so don't expect secrets here.

// Auth is disabled here only for local development convenience.
// Never deploy a production portal with authEnabled set to false.
// googleMapsApiKey is optional. When empty or a placeholder, the portal shows a
// not-configured message instead of loading Google Maps. Never commit a real key
// if the deployment pipeline manages this file.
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
  },
  googleMapsApiKey: ''
};
