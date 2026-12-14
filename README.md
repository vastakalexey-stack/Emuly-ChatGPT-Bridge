# Emuly ↔ ChatGPT Bridge

A small, allowlisted HTTP bridge between an Emuly Android phone and an AI client.

## Current scope

- List phones and inspect phone state.
- Start/stop a phone (stopping preserves its data).
- Capture a screenshot and read the UI tree.
- Tap coordinates and type restricted printable text.
- ChatGPT Actions contract: `openapi.yaml`.

It does **not** create or delete phones, run arbitrary shell commands, or expose ADB directly.

## Requirements

- Node.js 22+
- An Emuly account and GitHub sign-in
- A secure deployment if connecting from outside your own computer

## 1. Get an Emuly agent key

```sh
npm run auth
```

Open the Emuly verification URL, approve the displayed one-time code, then return to the terminal. The helper stores the resulting key in local `.env`. Never share or commit this file.

## 2. Configure the bridge

Copy `.env.example` to `.env`. Set `BRIDGE_ACCESS_TOKEN` to a long random secret (at least 24 characters). The Emuly key is filled by `npm run auth`.

## 3. Run locally

```sh
npm start
```

The service binds to `127.0.0.1:8787` by default. It requires the bridge bearer token on every route except `/health`.

## Run in GitHub Codespaces (recommended for first test)

1. Open the repository and choose **Code → Codespaces → Create codespace on main**.
2. In the Codespace terminal run `npm run auth`, then approve the one-time code at the Emuly verification page.
3. Create `.env` from `.env.example` and set `BRIDGE_ACCESS_TOKEN` to a random secret of at least 24 characters.
4. Run `HOST=0.0.0.0 npm start`.
5. In the Codespaces **Ports** tab, keep port 8787 private for local testing. Only change it to Public when you are ready to connect a trusted external client; the bridge still requires its bearer token.

Do not put either token in a commit, issue, or chat message.

## 4. Try it

```sh
curl http://127.0.0.1:8787/health
curl -H "Authorization: Bearer YOUR_BRIDGE_ACCESS_TOKEN" http://127.0.0.1:8787/phones
```

## 5. Connect ChatGPT

For a ChatGPT custom GPT Action, deploy this service to a trusted HTTPS host, set the OpenAPI server URL in `openapi.yaml`, and configure the Action's bearer authentication with `BRIDGE_ACCESS_TOKEN`. Keep both secrets in the host's secret manager, not in GitHub.

This GitHub repository is source code only: GitHub does not run the bridge. ChatGPT cannot reach a service bound to localhost. Do not expose the service publicly until HTTPS and bearer authentication are configured.

## Security

- Bind to localhost unless using a properly secured HTTPS deployment.
- Keep `.env` out of Git.
- Use a unique random bridge token.
- Never paste Emuly or bridge keys into chat, screenshots, issues or commits.
- Destructive phone deletion and arbitrary shell commands are intentionally not exposed.
