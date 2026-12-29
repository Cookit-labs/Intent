# @intent/mobile

The Intent mobile app: the neobank on Stellar, built with Expo (React Native).

It lives in the monorepo so it can share code with the web app through `packages/`, and it talks
to the same backend: the route handlers in `apps/dapp/app/api`.

## Run it

Passkeys need native code and a domain that vouches for the app, so it runs in a development build,
not in Expo Go. Build one once, then again only when a native package or `app.json` changes:

```bash
pnpm install                                              # from the repository root
cd apps/mobile
npx eas-cli@latest init                                   # once per Expo account: links the project
npx eas-cli@latest build --profile development --platform android   # or ios
pnpm start                                                # then open the build on the phone
```

Checks: `pnpm typecheck`, `pnpm lint` and `pnpm test`. Add packages with `npx expo install <package>`
so versions match the Expo SDK.

Preview builds for testers use Stellar testnet. Android gives an APK to install, and iOS goes to
TestFlight:

```bash
npx eas-cli@latest build --profile preview --platform android
npx eas-cli@latest build --profile preview --platform ios --auto-submit
```

`EXPO_PUBLIC_STELLAR_NETWORK` (`testnet` or `mainnet`) picks the network on a backend that serves both.
In development, leave it out for the backend's default. Other builds don't start without it, and `eas.json` sets
it for each profile. `EXPO_PUBLIC_API_URL` points the app at another backend. It defaults to
`https://app.runintent.xyz/api`.
`EXPO_PUBLIC_PASSKEY_RP_ID` is the domain its passkeys belong to, `runintent.xyz` unless set. For another
domain on iOS, also change `associatedDomains` in `app.json`.

## Passkeys and the domain

Passkeys belong to `runintent.xyz`. The phone only lets the app use them if the domain names the app
in two files, which `apps/website` serves from its environment (see its `.env.example`):

| File                                      | Setting               | Where the value comes from                      |
| ----------------------------------------- | --------------------- | ----------------------------------------------- |
| `/.well-known/apple-app-site-association` | `APPLE_TEAM_ID`       | The Apple developer account                     |
| `/.well-known/assetlinks.json`            | `ANDROID_CERT_SHA256` | `eas credentials`, and Google Play once it's up |

Until a setting is there, its file answers 404 and creating a passkey fails on that platform.

The library is `react-native-passkey`. `react-native-passkeys` was the other candidate, but it pins an
alpha of Android's Credential Manager and refuses iPhones that have a passcode and no Face ID.

## How money moves

Quotes, names, banks, off-ramp orders, chat and history are the web app's own routes. Paying isn't: the
web routes build a transaction for a browser wallet, which a smart account can't sign. So every payment
goes through `src/money/spend.ts`: `POST /accounts/build`, one passkey prompt, `POST /accounts/submit`.

If the answer to a submit is lost, "Try again" sends the same signed payment, never a new one.

Off-ramps run on mainnet only, because the backend's naira routes do. On testnet the screen says so.

## What's here

| Path                     | What it does                                                      |
| ------------------------ | ----------------------------------------------------------------- |
| `src/app`                | The screens and the four tabs (Expo Router)                       |
| `src/account/flow.ts`    | Creating an account, signing in, and adding a recovery device     |
| `src/account/api.ts`     | The signed-in client, and the account and sign-in routes          |
| `src/money/api.ts`       | Every other route: quotes, names, banks, orders, chat and history |
| `src/money/spend.ts`     | One payment: build, passkey, submit, and a safe retry             |
| `src/chat`               | Reading a message, the agent race, and the chat bubbles           |
| `src/account/passkey.ts` | The phone's passkey prompts                                       |
| `src/account/errors.ts`  | Every error the person can see, as one plain sentence each        |
| `src/ui`                 | Text in Inter, buttons, notices. Colours come from `src/theme.ts` |

The roadmap for the beta is in the repository README and the `intent-docs` roadmap.
