// Copyright (c) Microsoft. All rights reserved.
const getRuntimeApiBaseUrl = () => {
  try {
    const deployment = (typeof global !== 'undefined' && global.DeploymentConfig) ||
      (typeof window !== 'undefined' && window.DeploymentConfig);
    const apiBaseUrl = deployment && deployment.cognito && deployment.cognito.apiBaseUrl;
    return apiBaseUrl ? String(apiBaseUrl).replace(/\/+$/, '') : '';
  } catch (error) {
    return '';
  }
};
const baseUrl = getRuntimeApiBaseUrl();
const validExtensions = ['.png', '.jpeg', '.jpg', '.svg'];

const Config = {
  serviceUrls: {
    config: `${baseUrl}/config/v1/`,
    iotHubManager: `${baseUrl}/iothubmanager/v1/`,
    telemetry: `${baseUrl}/telemetry/v1/`,
    power: `${baseUrl}/power/v1/`
  },
  // Constants
  defaultAjaxTimeout: 20000, // 20s
  maxRetryAttempts: 2,
  retryWaitTime: 2000, // On retryable error, retry after 2s
  retryableStatusCodes: new Set([ 0, 401, 502, 503 ]),
  paginationPageSize: 50,
  smallGridPageSize: 8,
  clickDebounceTime: 180, // ms
  gridResizeDebounceTime: 200, // ms
  dashboardRefreshInterval: 15000, // 15 seconds
  telemetryRefreshInterval: 1000, // 1 seconds
  validExtensions: validExtensions.join(),
  emptyValue: '--',
  maxTopAlerts: 5,
  maxAlertsCount: 1000,
  gridMinResize: 1200, // In px
  ruleSeverity: {
    info: 'info',
    warning: 'warning',
    critical: 'critical'
  },
  alertStatus: {
    open: 'open',
    closed: 'closed',
    acknowledged: 'acknowledged'
  },
  maxLogoFileSizeInBytes: 307200
};

export default Config;
