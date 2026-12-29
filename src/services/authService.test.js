// Copyright (c) Microsoft. All rights reserved.

import {
  AuthService,
  AUTH_STORAGE_KEYS,
  base64UrlEncode,
  buildAuthorizationUrl,
  buildLogoutUrl,
  createCodeChallenge,
  decodeJwtPayload,
  mapUserFromClaims,
  parseQueryString
} from './authService';

function createMemoryStorage() {
  const data = {};
  return {
    getItem: key => (Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: key => { delete data[key]; },
    dump: () => Object.assign({}, data)
  };
}

function createFakeDocument() {
  const root = {
    textContent: '',
    children: [],
    appendChild(child) { this.children.push(child); }
  };
  return {
    root,
    getElementById: id => (id === 'root' ? root : null),
    createElement: tagName => ({
      tagName,
      className: '',
      textContent: '',
      type: '',
      children: [],
      appendChild(child) { this.children.push(child); }
    })
  };
}

function createFakeWindow() {
  let randomCounter = 0;
  const location = {
    origin: 'https://portal.example.com',
    pathname: '/dashboard',
    search: '',
    hash: '',
    href: 'https://portal.example.com/dashboard'
  };
  location.assign = jest.fn(url => { location.href = url; });
  const history = {
    replaceState: jest.fn((state, title, url) => {
      const value = String(url || '/');
      const queryIndex = value.indexOf('?');
      location.pathname = queryIndex === -1 ? value : value.substring(0, queryIndex);
      location.search = queryIndex === -1 ? '' : value.substring(queryIndex);
      location.href = `${location.origin}${value}`;
    })
  };
  const localStorage = createMemoryStorage();
  const sessionStorage = createMemoryStorage();
  const crypto = {
    getRandomValues: bytes => {
      for (let i = 0; i < bytes.length; i++) {
        randomCounter = (randomCounter % 250) + 1;
        bytes[i] = randomCounter;
      }
      return bytes;
    },
    subtle: {
      digest: jest.fn(() => Promise.resolve(new Uint8Array([0x12, 0x34]).buffer))
    }
  };
  return {
    location,
    history,
    localStorage,
    sessionStorage,
    crypto,
    fetch: jest.fn(),
    document: createFakeDocument(),
    atob: value => atob(value)
  };
}

function setCognitoConfig(overrides) {
  const cognito = Object.assign({
    region: 'ap-southeast-1',
    userPoolId: 'ap-southeast-1_TestPool',
    clientId: 'client-123',
    hostedUiDomain: 'rms-portal-test',
    apiBaseUrl: 'https://api.example.com/prod/',
    redirectUri: 'https://portal.example.com/callback',
    logoutUri: 'https://portal.example.com/'
  }, overrides || {});
  global.DeploymentConfig = {
    authEnabled: true,
    authType: 'cognito',
    cognito
  };
}

function makeJwt(payload) {
  const encode = value => btoa(JSON.stringify(value))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.signature`;
}

describe('Cognito auth service', () => {
  let win;

  beforeEach(() => {
    AuthService._resetForTests();
    win = createFakeWindow();
    AuthService._window = win;
  });

  afterEach(() => {
    AuthService._resetForTests();
    delete global.DeploymentConfig;
  });

  it('is a no-op with disabled auth', () => {
    global.DeploymentConfig = { authEnabled: false };
    let callbackResult;
    let loadCalled = false;

    AuthService.initialize();
    expect(AuthService.isDisabled()).toBe(true);
    expect(AuthService.getAccessToken(token => { callbackResult = token; })).toBeUndefined();
    expect(callbackResult).toBe('client-auth-disabled');
    expect(AuthService.getCurrentUser()).toBeNull();

    return AuthService.onLoad(() => { loadCalled = true; }).then(() => {
      expect(loadCalled).toBe(true);
      expect(win.location.assign).not.toHaveBeenCalled();
    });
  });

  it('reports invalid configuration clearly', () => {
    expect(() => AuthService.initialize()).toThrow('global configuration is missing');
    global.DeploymentConfig = { authEnabled: true, authType: 'aad', cognito: {} };
    expect(() => AuthService.initialize()).toThrow('Unknown auth type: aad');
    global.DeploymentConfig = { authEnabled: true, authType: 'cognito', cognito: {} };
    expect(() => AuthService.initialize()).toThrow('missing: region, userPoolId, clientId, hostedUiDomain');
  });

  it('supports the auth helper functions', () => {
    expect(parseQueryString('?code=a%20b&state=x+y&flag')).toEqual({
      code: 'a b',
      state: 'x y',
      flag: ''
    });
    expect(base64UrlEncode(new Uint8Array([0x12, 0x34]))).toBe('EjQ');
    expect(base64UrlEncode(new Uint8Array([0xfb, 0xff]))).toBe('-_8');
    expect(decodeJwtPayload(makeJwt({ sub: 'user-1' }))).toEqual({ sub: 'user-1' });
    expect(decodeJwtPayload('not-a-jwt')).toBeNull();
    expect(mapUserFromClaims({
      sub: 'user-1',
      given_name: 'Ada',
      family_name: 'Lovelace',
      email: 'ada@example.com'
    })).toEqual({ Id: 'user-1', Name: 'Ada Lovelace', Email: 'ada@example.com' });
    expect(mapUserFromClaims({
      sub: 'user-2',
      'cognito:username': 'grace',
      email: 'grace@example.com'
    })).toEqual({ Id: 'user-2', Name: 'grace', Email: 'grace@example.com' });

    setCognitoConfig();
    const url = buildAuthorizationUrl({
      region: 'ap-southeast-1',
      clientId: 'client-123',
      hostedUiDomain: 'https://custom.example.com/',
      redirectUri: 'https://portal.example.com/callback'
    }, {
      state: 'state-1',
      nonce: 'nonce-1',
      codeChallenge: 'challenge-1'
    });
    expect(url).toBe(
      'https://custom.example.com/oauth2/authorize?response_type=code' +
      '&client_id=client-123' +
      '&redirect_uri=https%3A%2F%2Fportal.example.com%2Fcallback' +
      '&scope=openid%20email%20profile' +
      '&state=state-1&nonce=nonce-1&code_challenge=challenge-1' +
      '&code_challenge_method=S256'
    );
    expect(buildLogoutUrl({
      region: 'ap-southeast-1',
      clientId: 'client-123',
      hostedUiDomain: 'prefix.auth.ap-southeast-1.amazoncognito.com',
      logoutUri: 'https://portal.example.com/'
    })).toBe(
      'https://prefix.auth.ap-southeast-1.amazoncognito.com/logout' +
      '?client_id=client-123&logout_uri=https%3A%2F%2Fportal.example.com%2F'
    );
  });

  it('creates an S256 PKCE challenge', () => {
    const verifier = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~';
    return createCodeChallenge(verifier, win.crypto).then(challenge => {
      expect(challenge).toBe('EjQ');
      expect(win.crypto.subtle.digest).toHaveBeenCalledTimes(1);
      expect(win.crypto.subtle.digest.mock.calls[0][0]).toBe('SHA-256');
      const digestInput = new Uint8Array(win.crypto.subtle.digest.mock.calls[0][1]);
      expect(digestInput.length).toBe(verifier.length);
      expect(String.fromCharCode.apply(null, digestInput)).toBe(verifier);
    });
  });

  it('logs in with PKCE and completes the callback with state and nonce validation', () => {
    setCognitoConfig();
    AuthService.initialize();
    win.location.pathname = '/dashboard';
    win.location.search = '?filter=active';

    return AuthService.login().then(() => {
      expect(win.location.assign).toHaveBeenCalledTimes(1);
      const authorizeUrl = win.location.assign.mock.calls[0][0];
      expect(authorizeUrl.indexOf(
        'https://rms-portal-test.auth.ap-southeast-1.amazoncognito.com/oauth2/authorize?'
      )).toBe(0);
      const query = parseQueryString(authorizeUrl.split('?')[1]);
      expect(query.response_type).toBe('code');
      expect(query.client_id).toBe('client-123');
      expect(query.redirect_uri).toBe('https://portal.example.com/callback');
      expect(query.scope).toBe('openid email profile');
      expect(query.code_challenge_method).toBe('S256');
      expect(query.code_challenge).toBe('EjQ');
      expect(query.state.length).toBeGreaterThanOrEqual(16);
      expect(query.nonce.length).toBeGreaterThanOrEqual(16);

      const session = win.sessionStorage.dump();
      expect(session[AUTH_STORAGE_KEYS.state]).toBe(query.state);
      expect(session[AUTH_STORAGE_KEYS.nonce]).toBe(query.nonce);
      expect(session[AUTH_STORAGE_KEYS.pkceVerifier].length).toBeGreaterThanOrEqual(43);
      expect(session[AUTH_STORAGE_KEYS.returnTo]).toBe('/dashboard?filter=active');
      expect(win.localStorage.dump()).toEqual({});
      const verifier = session[AUTH_STORAGE_KEYS.pkceVerifier];

      const nowSeconds = Math.floor(Date.now() / 1000);
      const issuer = 'https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_TestPool';
      const idToken = makeJwt({
        sub: 'user-1',
        given_name: 'Ada',
        family_name: 'Lovelace',
        email: 'ada@example.com',
        nonce: query.nonce,
        iss: issuer,
        aud: 'client-123',
        exp: nowSeconds + 3600
      });
      const accessToken = makeJwt({
        sub: 'user-1',
        token_use: 'access',
        client_id: 'client-123',
        iss: issuer,
        exp: nowSeconds + 3600
      });
      win.fetch = jest.fn(() => Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          access_token: accessToken,
          id_token: idToken,
          refresh_token: 'refresh-1',
          expires_in: 3600,
          token_type: 'Bearer'
        })
      }));
      win.location.pathname = '/callback';
      win.location.search = `?code=code-123&state=${encodeURIComponent(query.state)}`;

      let mounted = false;
      return AuthService.onLoad(() => { mounted = true; }).then(() => {
        expect(mounted).toBe(true);
        expect(win.fetch).toHaveBeenCalledTimes(1);
        const [tokenUrl, options] = win.fetch.mock.calls[0];
        expect(tokenUrl).toBe(
          'https://rms-portal-test.auth.ap-southeast-1.amazoncognito.com/oauth2/token'
        );
        expect(options.method).toBe('POST');
        expect(options.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
        const body = parseQueryString(options.body);
        expect(body.grant_type).toBe('authorization_code');
        expect(body.client_id).toBe('client-123');
        expect(body.code).toBe('code-123');
        expect(body.redirect_uri).toBe('https://portal.example.com/callback');
        expect(body.code_verifier).toBe(verifier);

        expect(win.history.replaceState).toHaveBeenCalledWith(
          null, '', '/dashboard?filter=active'
        );
        const local = win.localStorage.dump();
        expect(local[AUTH_STORAGE_KEYS.accessToken]).toBe(accessToken);
        expect(local[AUTH_STORAGE_KEYS.idToken]).toBe(idToken);
        expect(local[AUTH_STORAGE_KEYS.refreshToken]).toBe('refresh-1');
        expect(local[AUTH_STORAGE_KEYS.tokenType]).toBe('Bearer');
        expect(parseInt(local[AUTH_STORAGE_KEYS.expiresAt], 10)).toBeGreaterThan(Date.now());
        expect(win.sessionStorage.dump()).toEqual({});
        expect(AuthService.getCurrentUser()).toEqual({
          Id: 'user-1',
          Name: 'Ada Lovelace',
          Email: 'ada@example.com'
        });
      });
    });
  });

  it('rejects a callback when the state does not match', () => {
    setCognitoConfig();
    AuthService.initialize();
    win.sessionStorage.setItem(AUTH_STORAGE_KEYS.state, 'expected-state');
    win.sessionStorage.setItem(AUTH_STORAGE_KEYS.pkceVerifier, 'verifier-value');
    win.sessionStorage.setItem(AUTH_STORAGE_KEYS.nonce, 'expected-nonce');
    win.location.pathname = '/callback';
    win.location.search = '?code=code-123&state=wrong-state';
    win.fetch = jest.fn();

    return AuthService.handleAuthCallback().then(() => {
      throw new Error('Expected callback rejection');
    }, error => {
      expect(error.message).toContain('state mismatch');
      expect(win.fetch).not.toHaveBeenCalled();
      expect(win.sessionStorage.dump()).toEqual({});
      expect(win.localStorage.dump()).toEqual({});
      expect(win.history.replaceState).toHaveBeenCalledWith(null, '', '/');
    });
  });

  it('rejects a callback when the ID token nonce does not match', () => {
    setCognitoConfig();
    AuthService.initialize();
    win.sessionStorage.setItem(AUTH_STORAGE_KEYS.state, 'state-1');
    win.sessionStorage.setItem(AUTH_STORAGE_KEYS.pkceVerifier, 'verifier-value');
    win.sessionStorage.setItem(AUTH_STORAGE_KEYS.nonce, 'expected-nonce');
    win.location.pathname = '/callback';
    win.location.search = '?code=code-123&state=state-1';
    const idToken = makeJwt({
      sub: 'user-1',
      nonce: 'different-nonce',
      exp: Math.floor(Date.now() / 1000) + 3600
    });
    win.fetch = jest.fn(() => Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        access_token: 'access-token',
        id_token: idToken,
        refresh_token: 'refresh-token',
        expires_in: 3600
      })
    }));

    return AuthService.handleAuthCallback().then(() => {
      throw new Error('Expected callback rejection');
    }, error => {
      expect(error.message).toContain('nonce mismatch');
      expect(win.fetch).toHaveBeenCalledTimes(1);
      expect(win.localStorage.dump()).toEqual({});
      expect(win.sessionStorage.dump()).toEqual({});
      expect(win.history.replaceState).toHaveBeenCalledWith(null, '', '/');
    });
  });

  it('handles a Hosted UI error callback without exchanging the code', () => {
    setCognitoConfig();
    AuthService.initialize();
    win.sessionStorage.setItem(AUTH_STORAGE_KEYS.state, 'state-1');
    win.location.pathname = '/callback';
    win.location.search = '?error=access_denied&error_description=User%20cancelled';
    win.fetch = jest.fn();

    return AuthService.handleAuthCallback().then(() => {
      throw new Error('Expected callback rejection');
    }, error => {
      expect(error.message).toContain('access_denied');
      expect(error.message).toContain('User cancelled');
      expect(win.fetch).not.toHaveBeenCalled();
      expect(win.sessionStorage.dump()).toEqual({});
      expect(win.history.replaceState).toHaveBeenCalledWith(null, '', '/');
    });
  });

  it('renders a safe error message when onLoad fails', () => {
    setCognitoConfig();
    win.location.pathname = '/callback';
    win.location.search = '?error=access_denied&error_description=%3Cscript%3Ebad%3C%2Fscript%3E';
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    return AuthService.onLoad(() => {
      throw new Error('App should not mount after an auth error');
    }).then(() => {
      expect(win.document.root.children.length).toBe(1);
      const container = win.document.root.children[0];
      expect(container.children[0].textContent).toContain('access_denied');
      expect(container.children[0].textContent).toContain('<script>bad</script>');
      expect(container.children[1].textContent).toBe('Sign in');
      errorSpy.mockRestore();
    });
  });

  it('returns a cached access token synchronously', () => {
    setCognitoConfig();
    AuthService.initialize();
    win.localStorage.setItem(AUTH_STORAGE_KEYS.accessToken, 'cached-token');
    win.localStorage.setItem(
      AUTH_STORAGE_KEYS.expiresAt,
      String(Date.now() + 60 * 60 * 1000)
    );
    let callbackToken;
    const result = AuthService.getAccessToken(token => { callbackToken = token; });
    expect(callbackToken).toBe('cached-token');
    expect(result).toBeUndefined();
  });

  it('refreshes a near-expiry token once for concurrent callers and preserves the refresh token', () => {
    setCognitoConfig();
    AuthService.initialize();
    const oldAccess = makeJwt({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 30 });
    const newAccess = makeJwt({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 });
    win.localStorage.setItem(AUTH_STORAGE_KEYS.accessToken, oldAccess);
    win.localStorage.setItem(AUTH_STORAGE_KEYS.refreshToken, 'refresh-1');
    win.localStorage.setItem(
      AUTH_STORAGE_KEYS.expiresAt,
      String(Date.now() + 30 * 1000)
    );

    let resolveFetch;
    const fetchPromise = new Promise(resolve => { resolveFetch = resolve; });
    win.fetch = jest.fn(() => fetchPromise);

    const first = new Promise(resolve => {
      AuthService.getAccessToken(token => resolve(token));
    });
    const second = new Promise(resolve => {
      AuthService.getAccessToken(token => resolve(token));
    });
    expect(win.fetch).toHaveBeenCalledTimes(1);
    const [tokenUrl, options] = win.fetch.mock.calls[0];
    expect(tokenUrl).toBe(
      'https://rms-portal-test.auth.ap-southeast-1.amazoncognito.com/oauth2/token'
    );
    const body = parseQueryString(options.body);
    expect(body.grant_type).toBe('refresh_token');
    expect(body.client_id).toBe('client-123');
    expect(body.refresh_token).toBe('refresh-1');

    resolveFetch({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        access_token: newAccess,
        expires_in: 3600,
        token_type: 'Bearer'
      })
    });
    return Promise.all([first, second]).then(tokens => {
      expect(tokens).toEqual([newAccess, newAccess]);
      expect(win.fetch).toHaveBeenCalledTimes(1);
      const local = win.localStorage.dump();
      expect(local[AUTH_STORAGE_KEYS.accessToken]).toBe(newAccess);
      expect(local[AUTH_STORAGE_KEYS.refreshToken]).toBe('refresh-1');
      expect(parseInt(local[AUTH_STORAGE_KEYS.expiresAt], 10)).toBeGreaterThan(Date.now());
    });
  });

  it('clears tokens when refresh fails and does not leak the refresh token in the error', () => {
    setCognitoConfig();
    AuthService.initialize();
    win.localStorage.setItem(AUTH_STORAGE_KEYS.accessToken, 'old-access');
    win.localStorage.setItem(AUTH_STORAGE_KEYS.refreshToken, 'refresh-secret-value');
    win.fetch = jest.fn(() => Promise.resolve({
      ok: false,
      status: 400,
      json: () => Promise.resolve({
        error: 'invalid_grant',
        error_description: 'Refresh token expired'
      })
    }));

    return AuthService.refreshAccessToken(true).then(() => {
      throw new Error('Expected refresh rejection');
    }, error => {
      expect(error.message).toContain('HTTP 400');
      expect(error.message).toContain('Refresh token expired');
      expect(error.message).not.toContain('refresh-secret-value');
      expect(win.localStorage.dump()).toEqual({});
      expect(AuthService.refreshPromise).toBeNull();
    });
  });

  it('logs out by clearing storage and redirecting to the Hosted UI logout endpoint', () => {
    setCognitoConfig();
    AuthService.initialize();
    win.localStorage.setItem(AUTH_STORAGE_KEYS.accessToken, 'access-token');
    win.localStorage.setItem(AUTH_STORAGE_KEYS.refreshToken, 'refresh-token');
    win.sessionStorage.setItem(AUTH_STORAGE_KEYS.state, 'state-1');
    win.sessionStorage.setItem(AUTH_STORAGE_KEYS.pkceVerifier, 'verifier-1');

    AuthService.logout();
    expect(win.localStorage.dump()).toEqual({});
    expect(win.sessionStorage.dump()).toEqual({});
    expect(win.location.assign).toHaveBeenCalledTimes(1);
    const logoutUrl = win.location.assign.mock.calls[0][0];
    expect(logoutUrl.indexOf(
      'https://rms-portal-test.auth.ap-southeast-1.amazoncognito.com/logout?'
    )).toBe(0);
    const query = parseQueryString(logoutUrl.split('?')[1]);
    expect(query.client_id).toBe('client-123');
    expect(query.logout_uri).toBe('https://portal.example.com/');
  });
});
