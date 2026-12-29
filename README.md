[![Build][build-badge]][build-url]
[![Issues][issues-badge]][issues-url]
[![Gitter][gitter-badge]][gitter-url]

* [Intro](#azure-pcs-remote-monitoring-webui)
* [Prerequisites](#prerequisites)
* [Build, Run and Test locally](#build-run-and-test-locally)
* [Contributing to the solution](#contributing-to-the-solution)

Remote Monitoring WebUI
=======================

React web app for the Remote Monitoring portal. In this branch it is served
from the portal stack and authenticates users with an Amazon Cognito User Pool
Hosted UI using OpenID Connect authorization code + PKCE (S256). No client
secret is used or stored in the browser.

Prerequisites
=============
## Setup Node
1. Install [node.js](https://nodejs.org/)
2. For development, you can use your preferred editor
   - [Visual Studio Code](https://code.visualstudio.com/)
   - [Atom](https://atom.io/)
   - [Sublime Text](https://www.sublimetext.com/)
   -  or other preferred editor

Build, run and test locally
===========================
* `cd webui`
* `npm install` (use `npm.cmd` from PowerShell if script execution is restricted)
* `npm start`: Launches the project in the browser and watches for changes.
* `npm run build`: Creates a production-ready build.
* `npm test`: Runs the tests in watch mode (use `CI=true npm test` or
  `npm test -- --runInBand` for a single run).

The toolchain in this repository was pinned for an older Node release;
`scripts/react-scripts.js` enables the OpenSSL legacy provider so the build
also works on newer Node versions. Updating Node and the build toolchain is
tracked separately from this phase.

Authentication and runtime configuration
=========================================
Runtime, non-secret configuration lives in [public/webui-config.js](public/webui-config.js).
The deployed portal rewrites this file with values from the portal stack outputs:

```js
var DeploymentConfig = {
  authEnabled: true,
  authType: 'cognito',
  cognito: {
    region: 'ap-southeast-1',
    userPoolId: '<portal user pool id>',
    clientId: '<portal app client id>',
    hostedUiDomain: '<prefix>.auth.ap-southeast-1.amazoncognito.com',
    apiBaseUrl: 'https://<portal api id>.execute-api.ap-southeast-1.amazonaws.com/<stage>',
    redirectUri: 'https://<portal cloudfront domain>/callback',
    logoutUri: 'https://<portal cloudfront domain>/'
  }
}
```

* `authEnabled` may be `false` only for local development. Never deploy a
  production portal with auth disabled.
* `hostedUiDomain` may be the full HTTPS base URL, a domain name, or just the
  Cognito domain prefix (the region is appended when needed).
* `redirectUri` must be registered on the Cognito app client. The Hosted UI
  redirects back to `/callback`; the app exchanges the code with PKCE, validates
  the ID token (required `token_use: id`, `iss`, `aud`, `sub`, `exp` and the
  callback `nonce`) alongside `state`, stores tokens, cleans the URL, and
  returns to the page where sign-in started.
* `logoutUri` must also be registered as an allowed sign-out URL. Logout clears
  local tokens/session state and redirects through the Hosted UI `/logout`
  endpoint.
* `apiBaseUrl` takes precedence over `REACT_APP_BASE_SERVICE_URL` at runtime and
  must point at the portal API Gateway base URL (including the stage).
* If `apiBaseUrl` is empty, `REACT_APP_BASE_SERVICE_URL` from `.env` is used for
  local development.

Tokens are stored in `localStorage` under `rms-portal-auth.*` keys (access,
ID, refresh, expiry) and the short-lived PKCE/state/nonce values are kept in
`sessionStorage`. Tokens are never logged. **The Cognito ID token is sent as the
`Authorization: Bearer` header by `HttpClient`**, because API Gateway and the
Lambdas validate the ID token's audience; the access token is stored for the
OAuth token response but is never used for API authorization. Requests retry
only according to the existing retry policy. The application refreshes tokens
near expiry with the refresh token and fails closed: a refresh response must
include a new ID token with valid required claims, otherwise stored tokens are
cleared and the user is sent to sign in again.

Configure environment variables to run locally
==============================================
Environment variables are configured in the [.env](.env) file. For local
development you can set:
- `REACT_APP_BASE_SERVICE_URL` (used only when `cognito.apiBaseUrl` is empty)

To run locally against a deployed portal, copy the portal stack outputs into
`public/webui-config.js` (or use a local gateway URL) and set:
- `cognito.redirectUri`: `http://localhost:3000/callback`
- `cognito.logoutUri`: `http://localhost:3000/`

The corresponding URLs must be registered on the portal app client. Do not
commit real user pool IDs or client IDs if the repository requires placeholders;
they are public identifiers, but still avoid committing live configuration.

Contributing to the solution
==============================
Please follow our [contribution guildelines](CONTRIBUTING.md) and the code style conventions.

References
==========
This project was bootstrapped with [Create React App](https://github.com/facebookincubator/create-react-app).

You can find a guide to using it [here](https://github.com/facebookincubator/create-react-app/blob/master/packages/react-scripts/template/README.md).

[build-badge]: https://img.shields.io/travis/Azure/pcs-remote-monitoring-webui.svg
[build-url]: https://travis-ci.org/Azure/pcs-remote-monitoring-webui
[issues-badge]: https://img.shields.io/github/issues/azure/pcs-remote-monitoring-webui.svg
[issues-url]: https://github.com/Azure/pcs-remote-monitoring-webui/issues/new
[gitter-badge]: https://img.shields.io/gitter/room/azure/iot-solutions.js.svg
[gitter-url]: https://gitter.im/azure/iot-solutions
