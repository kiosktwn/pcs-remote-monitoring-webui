// Copyright (c) Microsoft. All rights reserved.

import { Observable, TestScheduler } from 'rxjs';
import { HttpClient, retryHandler, classifyError } from './httpClient';
import Config from 'app.config';

const url = 'http://www.fakeurl.com';

test('ajax request has timeout parameter', () => {
  const request = HttpClient.createAjaxRequest({ url }, false);
  expect(request).toMatchObject({
    url,
    timeout: Config.defaultAjaxTimeout,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    }
  });
});

test('authenticated request includes csrf and bearer headers for a resolved token', () => {
  const request = HttpClient.createAjaxRequest({ url }, true, 'access-token');
  expect(request.headers).toMatchObject({
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'Csrf-Token': 'nocheck',
    'Authorization': 'Bearer access-token'
  });
});

test('authenticated request does not send a fake bearer token when auth is disabled', () => {
  const request = HttpClient.createAjaxRequest({ url }, true, 'client-auth-disabled');
  expect(request.headers).toMatchObject({
    'Csrf-Token': 'nocheck'
  });
  expect(request.headers['Authorization']).toBeUndefined();
});
