# Developer Docs

A place to collect useful information for developers that doesn't really fit elsewhere.

👉 See [CONTRIBUTING.md](../CONTRIBUTING.md) for how to get started participating in this project.

## JoinMarket Development Environment

For a complete development environment you need a local JoinMarket NG instance that the web UI can interact with. We provide a regtest environment that should give you everything needed to get started developing with JoinMarket NG. You can find details here: [docker/regtest/readme.md](../docker/regtest/readme.md).

## Running Jam Against JoinMarket NG

Jam v2 can talk directly to a separately running `jmwalletd` / orderbook watcher from `joinmarket-ng`. You do not need to run the Jam regtest compose or the reference implementation for this workflow.

### Local dev against the Jam regtest joinmarket-ng services

If you are using Jam's own regtest environment, the initialized joinmarket-ng services are exposed on specific host ports. In that case run:

```bash
npm run dev:ng:native
```

If your separately running joinmarket-ng services use different ports, you can override them directly:

```bash
JAM_BACKEND=joinmarket-ng \
JMWALLETD_API_PORT=28183 \
JMWALLETD_WEBSOCKET_PORT=28283 \
JMOBWATCH_PORT=8000 \
npm run dev
```

By default, `docker/regtest/docker-compose.yml` binds published host ports to `127.0.0.1` so regtest RPC/APIs are not exposed on the local network. Set `JAM_REGTEST_BIND_HOST=0.0.0.0` before `npm run regtest:up` if you need to reach them from another host.

## JoinMarket NG Regtest e2e Tests

The end-to-end tests are split into two tiers (Playwright projects):

- **smoke**: a fast journey that gates everything else. Runs against the isolated smoke environment.
- **regression**: long running tests that need makers (e.g. a successful collaborative send). Runs against the isolated smoke environment started with makers and only after the smoke suite passed. Runs in CI on pull requests and nightly (workflow "E2E Regression").

### Smoke Test

An automated end-to-end smoke test verifies the core browser-driven wallet journey against an isolated, pinned JoinMarket NG and Bitcoin Core regtest backend.

The smoke and regression environments also bind published ports to `127.0.0.1` by default. Set `JAM_REGTEST_BIND_HOST` before starting them to bind to a different host address.

The smoke journey validates:

- Disposable wallet creation and backup confirmation
- Wallet lock and unlock via UI
- Receiving confirmed regtest funds and exact balance display
- Direct sending with real transaction output and fee verification via Bitcoin Core RPC
- Browser reload session persistence
- Collaborative send reporting its (failed) outcome in the taker status until acknowledged

### Running the smoke test

1. Start the isolated smoke regtest services:

   ```bash
   npm run e2e:smoke:up
   ```

2. Run the Playwright smoke test:

   ```bash
   npm run test:e2e:smoke
   ```

3. When finished, tear down the isolated smoke environment:
   ```bash
   npm run e2e:smoke:down
   ```

Test evidence (screenshots and logs) is saved to `test-evidence/` and `test-results/`.

### Regression Tests

The regression suite verifies a successful collaborative send (CoinJoin) with real makers, including the
reported taker status and the transaction on chain. It runs against the isolated smoke environment started with
three additional makers (and a lowered minimum number of makers for the taker).

1. Start the isolated smoke environment with makers (creates, funds and starts the makers):

   ```bash
   npm run e2e:regression:up
   ```

2. Run the regression suite (the smoke suite runs first; add `--no-deps` to skip it):

   ```bash
   npm run test:e2e:regression
   ```

3. When finished, tear down the environment:
   ```bash
   npm run e2e:smoke:down
   ```

The suite fails right away if the orderbook contains no offers. It also works against the full regtest environment
(`npm run regtest:up` and `npm run regtest:init`), which uses the same ports - only run one of them at a time.

## Storybook

Storybook is used to inspect reusable UI and Jam components in isolation without running a full wallet flow.

Run it locally with:

```bash
npm run storybook:up
```

Build the static Storybook preview with:

```bash
npm run storybook:build
```

The Storybook Pages workflow publishes the latest `devel` version through GitHub Pages once Pages is configured to use GitHub Actions as its source.

Hosted preview:

```text
https://joinmarket-webui.github.io/jam/
```

## Locale and Time Zone in Tests

Jam formats numbers and dates with the runtime locale, and dates with the runtime time zone.
Unit tests must therefore not depend on the locale or time zone of the machine they run on.
Besides the regular build, CI runs the unit tests with other locales and time zones (e.g. `de_DE` with `America/New_York`).

- Wrap assertions that expect a specific format in `withRuntimeLocale(locale, callback)` from `src/test/withRuntimeLocale.ts`.
  It makes `locale` act as the runtime default locale for `toLocaleString()` & co. and `Intl.*Format`.
- Wrap assertions that depend on local dates in `withTimeZone(timeZone, callback)` from `src/test/withTimeZone.ts`.

Setting environment variables like `LC_ALL` is not sufficient to pin the locale, e.g. Node.js on Windows ignores it.
To reproduce the CI runs on Linux or macOS:

```bash
LANG=de_DE.UTF-8 LC_ALL=de_DE.UTF-8 TZ=America/New_York npm run test:unit
```

## Slow Tests

Long running or blocking tests, e.g. hashing with production-strength parameters, go into files named `*.slow.test.ts`.
They are excluded from `npm test` and the coverage report, as generating code coverage via v8 slows them down considerably.
Run them with:

```bash
npm run test:slow
```

## Linting

We use [ESLint](https://eslint.org/) with Flat Config (`eslint.config.js`) to ensure code quality and consistency across the codebase.

To check for linting errors:

```bash
npm run lint
```

To automatically fix fixable lint issues:

```bash
npm run lint:fix
```

Pull request builds will fail if ESLint is not happy with the code.

## Code Formatting

We use the [Prettier](https://prettier.io/) code formatter to keep a consistent code style.
Pull request builds will fail if Prettier is not happy with the code.
There's a couple of options on how to setup Prettier so that it formats your code automatically:

### NPM Script

Running `npm run format` will format the whole codebase (runs `lint:fix` followed by `format:write`).
You can also check formatting without modifying files by running:

```bash
npm run format:check
```

### Editor Integration

Prettier has great [editor integrations](https://prettier.io/docs/en/editors.html) which will automatically format all files you touch.

### Git Pre-Commit Hook

You can use a pre-commit hook that will automatically format all changes before committing them to Git.
We use [husky](https://github.com/typicode/husky) and [lint-staged](https://github.com/okonet/lint-staged) for that.

By default, the hook will be installed automatically as an [NPM postinstall script](https://docs.npmjs.com/cli/v6/using-npm/scripts#npm-install).

### Troubleshooting

If you're having issues with Husky not using the correct `$PATH`, you may need to setup a `~/.huskyrc` which will let you set up your path before the hook is run.
See [here](https://typicode.github.io/husky/#/?id=command-not-found) for more info.

## Running the Web UI Locally and Connecting to a Remote JoinMarket NG Instance

These instructions assume you want to run the web UI locally and connect it to a JoinMarket NG instance on your RaspiBlitz.
The process should be similar for other setups.
If you run the Web UI and JoinMarket NG on the same system, simply skip the SSH tunnel step.

### 🚨 Prerequisite: JoinMarket NG

To run the web UI locally you need to connect it to a running JoinMarket NG instance.

#### 1. Install JoinMarket NG

Install [JoininBox](https://github.com/openoms/joininbox) on your [RaspiBlitz](https://github.com/rootzoll/raspiblitz):

```
Services > j [BTC JoinMarket+JoininBox menu]
```

Or follow the JoinMarket NG [installation guide](https://joinmarket-ng.github.io/joinmarket-ng/install/) if you're on another system.

### 🚨 Prerequisite: JoinMarket NG API Service

This app makes use of the JoinMarket NG API.

#### 2. SSL Certificate

As the joinmarket user on your RaspiBlitz, generate a self-signed certificate for the JoinMarket NG API Service as described [here](https://linuxize.com/post/creating-a-self-signed-ssl-certificate/), and put the certificate and the key in the `~/.joinmarket-ng/ssl/` directory.

_Hint:_ To login as the JoinMarket user, you can ssh into your RaspiBlitz, type `jm`, and exit the JoininBox menu.

Create the SSL directory:

```bash
(jmvenv) joinmarket@raspberrypi:~ $ mkdir ~/.joinmarket-ng/ssl/
```

Generate the certificate and associated key:

```bash
openssl req -newkey rsa:4096 -x509 -sha256 -days 3650 -nodes -out ~/.joinmarket-ng/ssl/cert.pem -keyout ~/.joinmarket-ng/ssl/key.pem
```

_Hint:_ You don't have to enter anything meaningful, you can just hit the return key a couple of times.

#### 3. API Service

Start the JoinMarket NG [API service](https://joinmarket-ng.github.io/joinmarket-ng/README-jmwalletd/):

```bash
(jmvenv) joinmarket@raspberrypi:~/joinmarket-ng $ jmwalletd serve
```

You should see the following:

```text
2021-11-18 18:16:57,639 [INFO]  Starting jmwalletd on port: 28183
2021-11-18 18:16:57,661 [INFO]  Joinmarket daemon listening on port 27183
```

#### 4. SSH Tunnel

Create an SSH tunnel for the API service. On the machine where you want to run the web UI, add the following lines to your `~/.ssh/config` file:

```conf
Host raspiblitz
  HostName 192.168.X.X # (IP address of your RaspiBlitz)
  User admin
  ForwardAgent yes
  LocalForward 28183 localhost:28183
```

### 💻 Download, Install, Jam

In short:

```bash
git clone https://github.com/joinmarket-webui/jam.git
cd jam/
npm install && npm run dev
```

## Resources

- yup (GitHub): https://github.com/jquense/yup
- react-hook-form (GitHub): https://github.com/react-hook-form/react-hook-form
- react-query (GitHub): https://github.com/TanStack/query
