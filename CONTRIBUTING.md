# Contributing to This Project

This is a [free](https://www.gnu.org/licenses/license-list.html#Expat) and [open-source](https://opensource.org/licenses/MIT) software project and we love receiving pull-requests, bug reports, ideas, and feedback from everyone.
The aim of this document is to help you get setup for participating in all areas of this project quickly—whether that's submitting code via a pull request, testing the latest iteration, reporting issues, writing documentation, etc.

## Understanding the Components Involved

Jam is a web UI for [JoinMarket NG](https://github.com/joinmarket-ng/joinmarket-ng) with focus on user-friendliness.
The web UI's purpose is to be a rather lightweight front end for the JoinMarket NG API.
To function, the web UI needs to connect to an instance of JoinMarket NG with [the API service](https://joinmarket-ng.github.io/joinmarket-ng/README-jmwalletd/) running.

You don't need to worry about that, though.
To ease development and testing, we provide a Docker setup that runs JoinMarket NG and its API service in a regtest setup.

## Local setup (regtest and UI)

After cloning the repo (see the section below for _how_ you clone—fork vs upstream), do the following once:

Use Node.js 26.15.1 or later and npm 11.19.0 or later. If you use nvm, run `nvm install` and `nvm use` to select the Node.js version pinned in `.nvmrc`.

Install dependencies:

```sh
npm install
```

Start the JoinMarket NG HTTP API service in regtest.
It isn't needed to dig deeper into how it works to use it.
However, if you want to find out more about it, see [docker/regtest/readme.md](docker/regtest/readme.md).

```sh
npm run regtest:up
```

Initialize the regtest setup:

```sh
npm run regtest:init
```

This creates and funds a wallet `Satoshi` with password `test`.

Start the UI on port 5173:

```sh
npm run dev
```

## Submitting a Pull Request

[Fork](https://github.com/joinmarket-webui/jam/fork), then clone your fork:

```sh
git clone git@github.com:<your-username>/jam.git
```

Follow the [Local setup (regtest and UI)](#local-setup-regtest-and-ui) above.

Make your changes and be sure to manually test them before submitting them to us.

Once you're sure the changes work well, push to your fork and [submit a pull request](https://github.com/joinmarket-webui/jam/compare/).
We will try to at least comment on your pull request within a couple of days. We may suggest some changes, improvements, or alternatives.

Some things that will increase the chance that your pull request is accepted:

- Make sure the changes work well and cover edge cases.
- Make sure your code is formatted. This should happen automatically using a Git commit-hook. If not, see [docs/developing.md](docs/developing.md) for more details.
- Write a meaningful pull request description message.

If your pull request is accepted, a maintainer will squash it into devel.
We follow the [conventional commits](https://www.conventionalcommits.org/en/v1.0.0/) convention when squashing pull requests to devel.
You can follow this convention for commits on your fork but this isn't a requirement for your pull request to be accepted.

## Testing the Latest Iteration

Clone this repo:

```sh
git clone git@github.com:joinmarket-webui/jam.git
```

Checkout the version you want to test. If you want to test the cutting edge development version, simply skip this step and test directly on devel.

```sh
git fetch --tags
git checkout <version>
```

Follow the [Local setup (regtest and UI)](#local-setup-regtest-and-ui) above.

Enjoy the test drive!

## Dev Setup

When running Jam in dev mode, additional Jam instances are provided by default. These instances can be used to set up different wallets and simulate collaborative transactions. A block explorer and RPC terminal are also available for directly interacting with the regtest node.

Information on how to access these development features can be found at [http://localhost:5173/dev/setup](http://localhost:5173/dev/setup).

### Resetting regtest (clean slate)

To wipe all regtest state (wallets, fidelity bonds, etc.) and get a fresh wallet so you can test flows like Create Fidelity Bond again from scratch:

```sh
npm run regtest:clear
npm run regtest:up
npm run regtest:init
```

Then restart the UI (`npm run dev` if it was stopped). You will have a new `Satoshi` wallet with no fidelity bonds.

## Reporting Issues

Reporting an issue is as easy as [opening one on GitHub](https://github.com/joinmarket-webui/jam/issues/new).
Be sure to provide a detailed description of what you think is wrong and add as much context as possible.
If applicable, include step-by-step instruction on how to reproduce the issue.
Before you submit an issue, please have a quick look at the [currently open issues](https://github.com/joinmarket-webui/jam/issues).
You might find that another person has already reported the same thing.
