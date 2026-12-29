# Remote Monitoring WebUI

React single-page application for the Remote Monitoring portal. It uses Amazon
Cognito Hosted UI with OpenID Connect authorization code + PKCE (S256) and is
built with [Vite](https://vite.dev/) and tested with
[Vitest](https://vitest.dev/). Device simulation and GitHub release-notes
features are not part of this portal build.

## Prerequisites

1. Install [Node.js](https://nodejs.org/) (the toolchain is pinned for Node 20+
   and modern npm).
2. Use your preferred editor (Visual Studio Code, etc.).

## Build, run and test locally

```sh
cd webui
npm ci
npm run dev      # local development server
npm run build    # production build in build/
npm run preview  # preview the production build
npm test         # run the Vitest suite once
```

From PowerShell, use `npm.cmd` if script execution is restricted.

## Authentication and runtime configuration

Runtime, non-secret configuration lives in `public/webui-config.js` and is
served as `/webui-config.js`, loaded by `index.html` before the application
bundle. The deployed portal rewrites it from the stack outputs:

```js
var DeploymentConfig = {
  authEnabled: true,
  authType: 'cognito',
  cognito: {
    region: 'ap-southeast-1',
    userPoolId: '<portal user pool id>',
    clientId: '<portal app client id>',
    hostedUiDomain: 'https://<prefix>.auth.ap-southeast-1.amazoncognito.com',
    apiBaseUrl: '',
    redirectUri: 'https://<portal cloudfront domain>/callback',
    logoutUri: 'https://<portal cloudfront domain>/'
  },
  googleMapsApiKey: ''
};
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
* `apiBaseUrl` is empty in the hosted portal: the WebUI calls the same-origin
  `/auth`, `/config`, `/iothubmanager`, and `/telemetry` paths, which CloudFront
  forwards to the portal API (stripping the `/config` prefix). There is no
  compile-time service URL fallback. If it is set, it must be an origin/base
  URL reachable from the browser without a path suffix.
* `googleMapsApiKey` is optional. Leave it empty or set it to a placeholder
  value (`not-configured`, `replace-me`) when no key is available; the map panel
  degrades gracefully instead of making requests with an invalid key. A real
  key is only needed for the dashboard map.

Tokens are stored in `localStorage` under `rms-portal-auth.*` keys and the
short-lived PKCE/state/nonce values are kept in `sessionStorage`. Tokens are
never logged. **The Cognito ID token is sent as the `Authorization: Bearer`
header by `HttpClient`**, because API Gateway and the Lambdas validate the ID
token's audience; the access token is stored for the OAuth token response but
is never used for API authorization. Requests retry only according to the
existing retry policy. The application refreshes tokens near expiry with the
refresh token and fails closed: a refresh response must include a new ID token
with valid required claims, otherwise stored tokens are cleared and the user is
sent to sign in again.

## Hosted deployment

The WebUI is hosted from a private S3 bucket behind CloudFront (OAC) by the
`rms-poc-portal-web` stack. From the repository root:

```powershell
infra/aws-poc/webui/deploy.ps1 -Profile rms-poc -Region ap-southeast-1
infra/aws-poc/webui/smoke-test.ps1 -Profile rms-poc -Region ap-southeast-1
```

`deploy.ps1` builds the WebUI, deploys/updates the hosting stack, renders
`build/webui-config.js` with the empty same-origin API base URL,
Cognito settings and CloudFront callback URLs, and
uploads the build with no-cache settings for `index.html` and
`webui-config.js` and long cache lifetimes for hashed assets. See
`infra/aws-poc/webui/README.md` for options, including `-GoogleMapsApiKey` and
`-SkipBuild`. Use `teardown.ps1` to remove the stack.

The Vite development server listens on `http://localhost:3000` to match the
portal app client's registered local callback URL. To run locally against a
deployed portal, copy the portal stack outputs (and an optional Google Maps key)
into `public/webui-config.js`, keep `apiBaseUrl` empty, and start the dev server
with the portal API origin so same-origin API calls are proxied (including
stripping the `/config` prefix):

```powershell
$env:VITE_API_ORIGIN = 'https://<api id>.execute-api.ap-southeast-1.amazonaws.com'
npm.cmd run dev
```

Use these local callback values:

* `cognito.redirectUri`: `http://localhost:3000/callback`
* `cognito.logoutUri`: `http://localhost:3000/`

The corresponding URLs must be registered on the portal app client. Do not
commit real user pool IDs, client IDs or API keys.

## Contributing

Please follow the code style conventions and CONTRIBUTING.md guidance.
