# @intent/mobile

The Intent mobile app: the neobank on Stellar, built with Expo (React Native).

It lives in the monorepo so it can share code with the web app through `packages/`, and it talks
to the same backend: the route handlers in `apps/dapp/app/api`.

## Run it

From the repository root, after `pnpm install`:

```bash
cd apps/mobile
pnpm start        # opens Expo; scan the QR code with Expo Go, or press a / i for an emulator
pnpm typecheck
```

Add packages with `npx expo install <package>` so versions match the Expo SDK.

## What's here

Only the starting screen. The roadmap for the beta is in the repository README and the
`intent-docs` roadmap: the passkey smart wallet, moving money, the chat, bills, naira top-ups,
then open beta.
