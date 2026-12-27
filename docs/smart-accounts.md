# Smart accounts: the chain-neutral spec

Status: draft for review by the blockchain lead and the CTO. Tracks Cookit-labs/Intent#203.

The mobile neobank gives every user a smart account they open with a passkey (Face ID or a
fingerprint) instead of a wallet and a seed phrase. Intent runs on Stellar, Ethereum, Base, Monad,
Avalanche, Sui, Solana and NEAR, and each has its own account system. This document fixes the model
once: four plain concepts, **Signer**, **Policy**, **Session** and **Recovery**, with the same
meaning on every chain. A chain only supplies an implementation of them.

Only Stellar is being built now. Everything marked for other chains is design, not work.

## Contents

1. [Principles](#1-principles)
2. [Signers](#2-signers)
3. [Policies](#3-policies)
4. [Sessions (agent session keys)](#4-sessions-agent-session-keys)
5. [Recovery](#5-recovery)
6. [Address derivation](#6-address-derivation)
7. [Upgrades](#7-upgrades)
8. [Chain table](#8-chain-table)
9. [Cross-chain consistency](#9-cross-chain-consistency)
10. [Failure messages](#10-failure-messages)
11. [How this maps onto the code](#11-how-this-maps-onto-the-code)
12. [Implementation map](#12-implementation-map)
13. [Open questions](#13-open-questions)

## 1. Principles

- **Intent never holds user funds.** No Intent key can move money, add a signer, change a limit or
  upgrade an account. The backend builds unsigned transactions and submits signed ones, and that is
  all.
- **The contract is the source of truth.** Limits, session caps and recovery delays are enforced
  on-chain. The app and the backend show them and check them early, but a compromised app or
  backend can't get past them.
- **One model, many chains.** A chain that cannot express part of the model says so in the
  [chain table](#8-chain-table); it does not invent its own meaning.
- **Fail closed.** A missing price, an unreadable account or an unknown contract refuses the action
  with a message from [section 10](#10-failure-messages). Nothing is guessed.

## 2. Signers

A **Signer** is a key that can authorise the account. There are three roles.

| Role         | Key                                              | How many  | Can spend | Can change signers, policies, upgrade | Can start recovery |
| ------------ | ------------------------------------------------ | --------- | --------- | ------------------------------------- | ------------------ |
| **Main**     | Passkey, P-256 (secp256r1), WebAuthn             | exactly 1 | yes       | yes                                   | no (not needed)    |
| **Recovery** | Passkey, P-256, WebAuthn, on another device      | 0 to 3    | no        | no                                    | yes                |
| Co-signer    | none: **Intent holds no co-signer on any chain** | 0         | -         | -                                     | -                  |

Session keys are not Signers. They are scoped permissions, described in [section 4](#4-sessions-agent-session-keys).

### Rules

- **The main passkey** is created on the phone at onboarding and never leaves its secure element
  (or the platform's synced passkey store, see below). Every spend outside a Session, and every
  governance change, needs a fresh WebAuthn assertion from it.
- **Recovery passkeys** (N = 3 at most) live on other devices: a second phone, a laptop, a security
  key, or a trusted person's device. They can only start a recovery ([section 5](#5-recovery)).
  They can't spend, so losing one to a thief costs the user nothing but a cancelled recovery.
- **No Intent co-signer.** We considered a 2-of-2 or guardian key held by Intent and rejected it:
  it would make Intent a custodian in law and a target in practice, and it would give the backend
  a way to block or censor a user. The cost is that Intent can't rescue a user who loses every
  passkey; [section 5](#5-recovery) says how the app makes that plain.
- **The last signer can't be removed.** Removing the main passkey is only possible as the swap at
  the end of a recovery, which installs a new main passkey in the same step.
- **Synced passkeys.** iCloud Keychain and Google Password Manager sync passkeys between a user's
  devices. That is allowed for the main passkey and is the most likely way an ordinary user keeps
  access after losing a phone. The app still asks for one recovery passkey on a different account
  or device, because a synced passkey falls with the account that syncs it.

### What a signature carries

Every passkey signature is a WebAuthn assertion: `authenticatorData`, `clientDataJSON` and the
signature. The challenge in `clientDataJSON` commits to the chain's exact signature payload, so a
signature for one transaction can never authorise another:

- **Stellar:** a digest over the account, the Soroban auth payload hash and the context rules used,
  `sha256(XDR({ account, context_rule_ids, signature_payload }))`. This is OpenZeppelin's format. A
  passkey does not sign the payload hash directly, so a signature can't be moved to another account
  or another rule either.
- **ERC-4337:** the `userOpHash`.

The verifier checks the challenge, the user-presence and user-verification flags, and the signature.
On Stellar it does **not** check the origin or the `rpId`, following OpenZeppelin: the phone enforces
those when it lets an app use a passkey, and the backend checks them at sign-in
(Cookit-labs/Intent#206). Signatures arrive DER-encoded and are converted to 64-byte `r || s`, with S
normalised to the low half where the verifier requires it.

## 3. Policies

A **Policy** is a limit the account enforces on every spend, including spends a Session makes.
Every policy has a unit, a limit behaviour and a failure message.

### 3.1 Units and how USD becomes an asset amount

The user sets limits in **US dollars**, because that is the number a person can reason about. The
contract enforces **asset amounts** only: it has no oracle dependency, so a stale or manipulated
oracle can never loosen a limit.

- When the user sets a USD limit, the backend converts it into a per-asset amount for every asset
  the account holds or the limit names, using the prices the app already uses:
  `ChainModule.priceUsd` (`apps/dapp/lib/chains/types.ts`) for the chain modules, and Reflector
  through `apps/dapp/lib/lend/oracle.ts` on Stellar. Never Blend's pool oracle, which is a
  liquidation feed, not a market price.
- If any price is missing, setting the limit is refused (`PRICE_UNAVAILABLE`). The app does not
  fall back to a cached or guessed price.
- The per-asset amounts are written to the account in the same passkey-signed transaction. The app
  shows both: "$500 a day: up to 500 USDC or 1,190 XLM".
- Stablecoins pegged to the dollar (USDC, EURC at its own rate) convert at the oracle price, not
  at 1.0 by assumption.
- **Drift.** Asset prices move after a limit is set. The app compares the stored amounts with
  current prices once a day. If an asset's stored amount is now worth more than 110% of the USD
  limit, the app proposes a re-sync, which is a lowering and applies at once after one passkey
  prompt. Raising back up after a price fall follows the normal raise delay.
- An asset the account receives later has **no allowance** until a limit is set for it. Spending
  it is refused (`NO_LIMIT_FOR_ASSET`) and the app offers to extend the daily limit to it.

### 3.2 Daily spending limit

| Item            | Definition                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit            | Set in USD, stored and enforced per asset in the asset's smallest unit (stroops, wei, lamports, MIST, yoctoNEAR).                                  |
| Window          | Rolling 24 hours, measured in ledger or block time. Implementations may bucket it (24 hourly buckets) as long as no 24-hour span can exceed it.    |
| What counts     | Every outgoing value: transfers, swaps (the amount sold), supplies, repayments, approvals (the approved amount). Incoming value never counts.      |
| Default         | $500 a day, chosen at onboarding.                                                                                                                  |
| Range           | $0 (spending off) to $50,000. Above that needs a support review in the app, not a contract change.                                                 |
| Lowering        | Immediate. One main-passkey prompt.                                                                                                                |
| Raising         | Takes effect after **24 hours**. Cancellable by the main passkey during the delay. The account emits an event when it is queued and when it lands. |
| On breach       | The whole transaction is refused. No partial transfer.                                                                                             |
| Failure message | `DAILY_LIMIT_EXCEEDED`                                                                                                                             |

On Stellar this needs a policy of our own: OpenZeppelin's spending limit policy counts only
`transfer` calls, and everything in "What counts" has to be counted.

The raise delay is what makes the limit worth having: a thief who unlocks the phone can lower the
limit or spend within it, but has to wait a day to spend more, and the user gets a notification
and a cancel button in the meantime.

### 3.3 Per-transaction cap

| Item            | Definition                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Unit            | Same as the daily limit: USD set, per asset enforced.                                            |
| Default         | Off. The user can turn it on.                                                                    |
| Constraint      | Must be less than or equal to the daily limit. Setting it higher is refused (`CAP_ABOVE_LIMIT`). |
| Lowering        | Immediate.                                                                                       |
| Raising         | After 24 hours, like the daily limit.                                                            |
| On breach       | The transaction is refused.                                                                      |
| Failure message | `TX_CAP_EXCEEDED`                                                                                |

### 3.4 Contract allow-list

The allow-list is the set of contracts, and functions on them, the account may call **without
extra confirmation**.

| Item            | Definition                                                                                                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit            | Pairs of (contract address, function name). `*` for all functions of a contract is allowed only for token contracts the account holds.                                                        |
| Default         | The contracts the chain module already routes to: on Stellar, the USDC and XLM Stellar Asset Contracts, the Soroswap router and the Blend pools in `apps/dapp/lib/swap/contract-registry.ts`. |
| Inside the list | A call needs the main passkey as usual (or is open to a Session whose scope includes it).                                                                                                     |
| Outside it      | The contract refuses a Session call outright. A main-passkey call is allowed only with an explicit `confirm_unlisted` flag that the app sets after a full-screen warning naming the contract. |
| Adding          | Main passkey. Takes effect at once, because adding a contract does not raise any amount limit.                                                                                                |
| Removing        | Main passkey, at once.                                                                                                                                                                        |
| On breach       | Refused.                                                                                                                                                                                      |
| Failure message | `CONTRACT_NOT_ALLOWED`                                                                                                                                                                        |

Every spend through an allow-listed contract still counts against the daily limit and the
per-transaction cap. The allow-list removes friction, never limits.

### 3.5 What can't be changed by a policy

Policies can never be changed by a Session or a recovery passkey. Only the main passkey changes
them, and only the delays above apply.

## 4. Sessions (agent session keys)

A **Session** lets an Intent agent act for the user, inside narrow limits the account enforces, so
"save 20 USDC every Friday" doesn't need Face ID every Friday.

### 4.1 What a Session is

| Field          | Meaning                                                                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Session key    | A separate key: ed25519 or P-256, whichever the chain verifies cheaply. Not a passkey.                                                                                                           |
| Scope          | A list of (contract, function) pairs, each optionally pinned to arguments: for a transfer, the one recipient; for a swap, the tokens.                                                            |
| Per-call cap   | The most one call may move, per asset.                                                                                                                                                           |
| Per-day cap    | The most the Session may move in a rolling 24 hours, per asset. Also counts against the account's daily limit.                                                                                   |
| Per-period cap | Optional. A period in whole days (1 to 180) and the most the Session may move in any rolling window of that length, per asset. "Up to ₦20,000 a month" is a 30-day period with a cap of ₦20,000. |
| Total cap      | Optional. The most it may move over its whole life, per asset.                                                                                                                                   |
| Expiry         | A ledger, block or timestamp. At most 180 days from grant. No Session is open-ended.                                                                                                             |
| Label          | The plain sentence the user approved, stored off-chain with the Session's ID and shown in the Sessions screen.                                                                                   |

Every cap that is set applies to every call, and the tightest one wins. The contract knows days, not
calendar months, so the app never says "a month" for a cap the account enforces over 30 days.

USD caps are converted to asset amounts at grant time, exactly as in [section 3.1](#31-units-and-how-usd-becomes-an-asset-amount).

### 4.2 What a Session can never do

A Session key can never add or remove a signer, change a policy, start or cancel a recovery,
upgrade the account, grant another Session, or call a contract outside its scope. The contract
checks this, not the backend.

### 4.3 Grant, use and revoke

- **Grant.** The agent proposes a Session in chat. The app shows the approval sheet below. One
  main-passkey prompt signs the grant transaction.
- **Use.** The scheduler signs with the session key. The account checks scope, caps, expiry and the
  account's own policies, then emits a Session-used event. A refusal is shown to the user as a
  notification with the message from [section 10](#10-failure-messages).
- **Revoke.** From the Sessions screen, one main-passkey prompt. Takes effect at once, in the same
  ledger or block. Expired Sessions are treated as revoked and can be removed by anyone to reclaim
  storage.
- **Where the key lives.** On the device a Session only runs while the phone is online; in a
  server-side signer it runs any time but is a target. Cookit-labs/Intent#209 decides. Either way,
  the on-chain caps are the safety net: a stolen session key can move at most the per-day cap,
  and the per-period and total caps where they are set, only to the scoped contracts and recipients,
  until it expires or is revoked.

### 4.4 What the user sees before approving

The approval sheet shows, in this order and in plain words:

1. **What it does**: one sentence built from the scope, for example "Pay Ikeja Electric".
2. **How much**: the per-call cap and the per-period cap, in naira or dollars, with the asset
   amount underneath: "Up to ₦20,000 each time, and ₦20,000 in any 30 days (about 13 USDC)". If the task
   repeats and no per-period cap is set, the sheet states what the per-day cap allows instead.
3. **Until when**: the expiry as a date: "Until 30 June 2027".
4. **Where it can send**: the recipient or the venue by name, with the address one tap away.
5. **What it can't do**: one fixed line: "It can't take more than this, send anywhere else, or
   change your account."
6. **How to stop it**: "You can stop it any time in Sessions."

The sheet refuses to render, and the grant is not built, if the scope can't be described in plain
words (an unlisted contract or an unrecognised function). No raw calldata is ever shown as the only
description.

## 5. Recovery

**Recovery** replaces a lost main passkey using a recovery passkey and a time delay.

### 5.1 Flow

1. **Add a recovery passkey.** On the new device, the user creates a passkey; the phone shows a
   QR code or link that carries the new public key; the main passkey signs `add_signer(recovery)`.
   Onboarding asks for one and keeps asking (gently) until there is one.
2. **Start recovery from the new device.** The user creates a new passkey on the new phone and
   signs `start_recovery(new_main_pubkey)` with a recovery passkey. Only one recovery can be
   pending at a time.
3. **Delay: 48 hours.** The account emits a recovery-started event. The backend notifies every
   device that holds a passkey for this account (push, and email if the user gave one). During the
   delay **any current main passkey can cancel** the recovery with one prompt.
4. **Swap.** After 48 hours, anyone may call `complete_recovery`. In one step the old main passkey
   is removed and the new one becomes main. Active Sessions are revoked in the same step, since
   they were granted by a key that may be in an attacker's hands. Policies stay as they were.
   Recovery passkeys stay too, so the app then asks the user to review them: whoever held the old
   phone may have added one of their own.

Removing a recovery passkey also cancels a pending recovery, since that passkey may have started it.

During the delay the account works normally for the old main passkey, so a user who finds their
phone just cancels. A recovery passkey can never spend, so an attacker holding one can only start a
recovery that the user will see and cancel.

### 5.2 If every passkey is lost

If the main passkey and every recovery passkey are lost, **the funds are unrecoverable**. Intent
holds no key and cannot move them, and neither can anyone else. Synced passkeys
([section 2](#2-signers)) make this rare, not impossible.

The app says this at onboarding, before the account is funded, in these words or plainer:

> Your account is opened only by your passkey. Intent can't open it for you. If you lose every
> device with your passkey and you haven't added a recovery passkey, your money can't be
> recovered by anyone. Add a recovery passkey on another device now.

The same line appears on the home screen until a recovery passkey exists.

## 6. Address derivation

An account's address on each chain is computed from the main passkey's public key and a salt
**before the account is deployed**, so the user can receive money at once. The account is deployed
on its first outgoing transaction (or earlier, if fee sponsorship decides to), with the first
signer set in the deploy call.

### 6.1 Inputs

- `pubkey`: the main passkey's P-256 public key at **onboarding**, as 65-byte uncompressed SEC1
  (`0x04 || X || Y`).
- `index`: a 32-bit unsigned integer, 0 for a user's first account. Reserved for a user who ever
  needs a second account from the same passkey.
- `salt = sha256( utf8("intent.smart-account.v1") || u32_be(index) )`.
- `account_seed = sha256( pubkey || salt )`.

### 6.2 Per chain

| Chain                            | Address                                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stellar                          | Contract ID from the Intent factory's address and `account_seed` as the deployer salt (`HashIDPreimage::ContractId`). `predict_address` on the factory. |
| Ethereum, Base, Monad, Avalanche | `CREATE2` from the Intent factory with `account_seed` as the salt and the account's init code hash, the same on every EVM chain.                        |
| Sui                              | Derived from the passkey's public key by Sui itself (flag `0x06`, then the key); no salt.                                                               |
| Solana                           | A PDA of the smart-wallet program, seeds `["intent", account_seed]`.                                                                                    |
| NEAR                             | Open research ([section 8](#8-chain-table)).                                                                                                            |

### 6.3 Rules

- **The salt scheme must never change.** Changing the prefix, the encoding or the order changes
  every future address, and a user's money sent to the old predicted address would be at an address
  nobody can deploy. A new scheme, if ever needed, gets a new prefix (`v2`) and lives alongside v1.
- **The factory address per chain must never change** for the same reason. A new factory version
  is deployed alongside, never in place.
- **The address is bound to the onboarding key, not to the current main key.** After a recovery
  the main passkey is different but the address is not. A new install therefore finds the account
  by the passkey's credential ID in the `smart_accounts` table (Cookit-labs/Intent#204) and checks
  it against the account's on-chain signer list; it does not re-derive from the new key.
- **Front-running is harmless.** Anyone can deploy anyone's account, but the deploy always sets the
  key that the address was derived from as the main signer, so the result belongs to its owner.

## 7. Upgrades

- **Who.** Only the user's own main passkey can upgrade the account code. Intent can't, a Session
  can't, a recovery passkey can't. There is no admin key on the account and none on the factory that
  reaches deployed accounts.
- **What.** Upgrades replace the account's code with a new audited version from the
  `intent-stellar-contracts` releases (and later the EVM and other repos). The app only offers
  versions whose code hash is listed in the release notes of a tagged, audited release.
- **Delay.** An upgrade takes effect 48 hours after it is signed and can be cancelled by the main
  passkey in that time, so a thief with an unlocked phone can't swap in hostile code at once.
- **Storage.** A new version must read the old version's storage. Migrations run in the upgrade
  call itself; a version that needs a manual step is not released.
- **How upgrades are announced.**
  1. A release in the contracts repo with the code hash, the audit report, the changes and how to
     verify the hash from source.
  2. An entry in this repository's changelog and a post on Intent's channels.
  3. An in-app card: what changes, in plain words, with "Upgrade" and "Not now". Upgrades are never
     automatic and never required to keep spending, except for a security fix, which the card says.
- **On Stellar, a factory deploys one version for good.** An address doesn't depend on the code that
  ends up there, so whoever could change the factory's code could take the money waiting at every
  address not yet deployed. A new version needs a new factory, which gives different addresses, so
  the account must be final before mainnet. Older accounts stay on their version until the user
  upgrades.
- The first Stellar account has no upgrade call yet. Until it does, a deployed account can't change
  its code.

## 8. Chain table

Status values: **supported** (the chain can express the model natively today), **supported with
workaround** (possible today with extra machinery, named below), **open research** (no agreed
design yet).

| Chain               | How passkey signatures are verified                                                                                                                                                                             | Account standard we build on                                                                                                                          | What can't be done yet                                                                                                                                      | Status                    | Source                                                                                                                                                                                       |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stellar             | Native `secp256r1_verify` host function since Protocol 21, called from the account's `__check_auth`.                                                                                                            | Soroban custom account (contract account) on OpenZeppelin's audited Stellar Smart Account contracts, not the legacy Passkey Kit.                      | Nothing blocking. Fees need a sponsor for a contract account holding no XLM (Cookit-labs/Intent#205).                                                       | supported                 | [Stellar smart wallets](https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets), [OpenZeppelin stellar-contracts](https://docs.openzeppelin.com/stellar-contracts) |
| Ethereum            | P-256 precompile at `0x100` (EIP-7951, live since the Fusaka upgrade), called by an ERC-7579 validator module.                                                                                                  | ERC-4337 account with ERC-7579 modules: passkey validator, hooks for limits, session-key module.                                                      | Needs a bundler and a paymaster for sponsored fees.                                                                                                         | supported                 | [EIP-7951](https://eips.ethereum.org/EIPS/eip-7951)                                                                                                                                          |
| Base                | P-256 precompile at `0x100` (RIP-7212, same interface as EIP-7951).                                                                                                                                             | ERC-4337 + ERC-7579, as Ethereum.                                                                                                                     | As Ethereum.                                                                                                                                                | supported                 | [Base precompiles](https://docs.base.org/specifications/base-protocol/execution/precompiles), [RIP-7212](https://github.com/ethereum/RIPs/blob/master/RIPS/rip-7212.md)                      |
| Monad               | P-256 precompile at `0x0100`, per EIP-7951.                                                                                                                                                                     | ERC-4337 + ERC-7579, as Ethereum.                                                                                                                     | Confirm bundler and paymaster availability on Monad mainnet before building.                                                                                | supported                 | [Monad precompiles](https://docs.monad.xyz/developer-essentials/precompiles)                                                                                                                 |
| Avalanche (C-Chain) | P-256 precompile at `0x100` from ACP-204, activated in the Granite upgrade. The activation timestamp on C-Chain mainnet must be recorded here before building.                                                  | ERC-4337 + ERC-7579, as Ethereum.                                                                                                                     | Confirm the mainnet activation block and bundler support. Until confirmed, fall back to a Solidity P-256 verifier (much more gas).                          | supported with workaround | [ACP-204](https://docs.avax.network/docs/acps/204-precompile-secp256r1), [Granite upgrade](https://docs.avax.network/blog/granite-upgrade)                                                   |
| Sui                 | Native passkey signature scheme (flag `0x06`), verified by validators.                                                                                                                                          | Sui passkey address for the signer, with a Move account object holding policies, sessions and recovery.                                               | Passkey addresses alone can't enforce limits or recovery; those need the Move account object, which we would write. No audited standard to build on yet.    | supported with workaround | [Sui passkeys](https://docs.sui.io/concepts/cryptography/passkeys)                                                                                                                           |
| Solana              | Passkeys can't sign Solana transactions directly. The secp256r1 precompile (SIMD-0075, on mainnet since 2025) verifies the WebAuthn signature as a separate instruction, which a smart-wallet program inspects. | A smart-wallet program that owns a PDA per account and checks the precompile instruction. A relayer pays fees as the transaction's ed25519 fee payer. | No native P-256 account. Programs can't call the check themselves until P-256 syscalls (SIMD-0565) are live. Needs an audited wallet program and a relayer. | supported with workaround | [Solana passkeys and RSA in programs](https://solana.com/upgrades/passkeys-and-rsa-in-programs), [solana-secp256r1-program](https://docs.rs/crate/solana-secp256r1-program/3.0.0)            |
| NEAR                | No P-256 access key type and no P-256 host function. Options: verify P-256 in a Wasm contract (gas cost unmeasured), or bridge through Chain Signatures.                                                        | Undecided.                                                                                                                                            | Everything: no agreed design.                                                                                                                               | open research             | [NEAR access keys](https://docs.near.org/protocol/access-keys)                                                                                                                               |

### Concept mapping

| Spec name | Stellar (OpenZeppelin)                         | EVM (ERC-4337 / ERC-7579)       | Sui                              | Solana                                   |
| --------- | ---------------------------------------------- | ------------------------------- | -------------------------------- | ---------------------------------------- |
| Account   | Smart Account contract                         | ERC-4337 account                | Move account object              | Smart-wallet PDA                         |
| Signer    | Signer (external, passkey verifier)            | Validator module entry          | Passkey public key in the object | Registered P-256 key in the wallet state |
| Policy    | Policy attached to a context rule              | Hook module                     | Move policy fields               | Program-enforced limits                  |
| Session   | Context rule with a scoped signer and policies | Session-key validator module    | Scoped key entry with caps       | Scoped key entry with caps               |
| Recovery  | Recovery signer with a timelocked rule         | Recovery module with a timelock | Timelocked swap in the object    | Timelocked swap in the program           |

## 9. Cross-chain consistency

**Decision: the user sets one value; each chain enforces its own copy; the backend syncs them.**

- The user sets the daily limit, the per-transaction cap and the allow-list once, in USD. The
  backend stores that setting and builds one transaction per chain where an account is deployed.
- **Limits are per chain, not shared.** No chain can read another's spending, so each chain's
  account enforces the full limit on its own. The worst case is therefore the limit times the
  number of deployed accounts. Accounts are deployed lazily, on first use, which keeps that number
  low; the limits screen shows it in plain words ("Each of your 2 accounts can spend up to $500 a
  day").
- **One prompt per chain, for now.** A passkey assertion signs one challenge, and each chain's
  payload is different, so each chain needs its own prompt. A single prompt over a combined
  challenge is possible later (the challenge is a hash of all the payloads, and each verifier
  checks its own payload's inclusion) but is not part of v1.
- **New accounts start with the current setting.** When an account is deployed on a new chain,
  the deploy call carries the user's current limits, so there is no window with no limit.
- **Partial failure.** Each chain's change is applied and recorded independently. The backend keeps
  a per-chain status: `applied`, `pending` (raise delay running), `failed`.
  - A **lowering** that fails on one chain is retried until it lands, and the limits screen says
    "Lower limit on Stellar, still applying on Base" with a retry button. The app never shows the
    new limit as in force where it isn't.
  - A **raise** that fails on one chain leaves that chain at the old, lower limit, which is safe.
  - Signers, Sessions and recovery are **per chain** too. A Session is granted on the chain its task
    runs on. A recovery must be run on every chain the account is deployed on; the app does it as
    one guided flow and shows which chains are done.

## 10. Failure messages

Every refusal has a stable code (used by the contract's error, the API and the tests) and one
sentence the app shows. The contract returns the code; the app owns the wording.

| Code                   | Raised by                        | Message shown to the user                                                                                         |
| ---------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `DAILY_LIMIT_EXCEEDED` | Daily limit                      | "This is over your daily limit of $500. You can send up to $120 more today, or raise the limit (takes 24 hours)." |
| `TX_CAP_EXCEEDED`      | Per-transaction cap              | "This is over your limit of $200 for one payment."                                                                |
| `CAP_ABOVE_LIMIT`      | Setting the per-transaction cap  | "The limit for one payment can't be higher than your daily limit."                                                |
| `NO_LIMIT_FOR_ASSET`   | Daily limit                      | "You haven't set a limit for EURC yet. Add it to your daily limit to spend it."                                   |
| `PRICE_UNAVAILABLE`    | Setting a limit or Session       | "We can't get a price for XLM right now, so we can't set this limit. Try again in a few minutes."                 |
| `CONTRACT_NOT_ALLOWED` | Allow-list                       | "This app isn't on your approved list. Review it before you continue."                                            |
| `LIMIT_RAISE_PENDING`  | Daily limit, per-transaction cap | "Your new limit starts at 14:05 tomorrow. Until then your limit is $500."                                         |
| `SESSION_OUT_OF_SCOPE` | Session                          | "Your automatic payment tried something you didn't allow, so it was stopped."                                     |
| `SESSION_CALL_CAP`     | Session                          | "This automatic payment was more than the ₦20,000 you allowed each time, so nothing was sent."                    |
| `SESSION_DAILY_CAP`    | Session                          | "This automatic payment has reached its limit for today."                                                         |
| `SESSION_PERIOD_CAP`   | Session                          | "This automatic payment has used the ₦20,000 you allowed for these 30 days. It can run again on 14 July."         |
| `SESSION_TOTAL_CAP`    | Session                          | "This automatic payment has used everything you allowed it. Set it up again to keep it going."                    |
| `SESSION_EXPIRED`      | Session                          | "This automatic payment ended on 30 June. Set it up again to keep it going."                                      |
| `SESSION_REVOKED`      | Session                          | "You stopped this automatic payment."                                                                             |
| `SESSION_FORBIDDEN_OP` | Session                          | "Automatic payments can't change your account."                                                                   |
| `NOT_AUTHORISED`       | Any signer check                 | "This needs your passkey."                                                                                        |
| `LAST_SIGNER`          | Removing a signer                | "You can't remove your only passkey."                                                                             |
| `TOO_MANY_RECOVERY`    | Adding a recovery passkey        | "You already have 3 recovery passkeys. Remove one first."                                                         |
| `RECOVERY_PENDING`     | Starting a recovery              | "A recovery is already in progress for this account."                                                             |
| `RECOVERY_TOO_EARLY`   | Completing a recovery            | "Recovery finishes at 09:30 on Friday. Your old passkey can still cancel it until then."                          |
| `RECOVERY_CANCELLED`   | Completing a recovery            | "This recovery was cancelled from your other device."                                                             |
| `UPGRADE_TOO_EARLY`    | Completing an upgrade            | "This update finishes at 09:30 on Friday."                                                                        |
| `UPGRADE_NOT_RELEASED` | App, before building             | "This version isn't an approved Intent release."                                                                  |

## 11. How this maps onto the code

The account layer follows the pattern chains already use: a common interface, one module per
chain, a registry.

- Chain transactions today: `ChainModule` and `ChainVenue` in `apps/dapp/lib/chains/types.ts`,
  registered in `apps/dapp/lib/chains/registry.ts`. They keep working unchanged.
- The account side: `ChainAccountAdapter` in `packages/accounts` (Cookit-labs/Intent#204), one
  adapter per chain, registered the same way. Its methods map onto this spec: `predictAddress`
  ([6](#6-address-derivation)), `buildAddSigner` / `buildRemoveSigner` ([2](#2-signers), [5](#5-recovery)),
  `buildSetLimit` ([3](#3-policies)), `buildGrantSession` / `buildRevokeSession` / `listSessions`
  ([4](#4-sessions-agent-session-keys)).
- The interface carries no chain types. Envelopes are opaque strings with a chain tag, and the
  failure codes in [section 10](#10-failure-messages) are the shared error vocabulary.
- Browser wallets (`apps/dapp/lib/adapters/stellar-adapter.ts`, `evm-adapter.ts`) stay as they are
  for web users. Smart accounts are an addition, not a replacement, on web.

## 12. Implementation map

| Issue                                                                                                | Sections it implements                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cookit-labs/intent-stellar-contracts#6 Soroban smart account with passkey and recovery signers       | [2 Signers](#2-signers), [5 Recovery](#5-recovery), [7 Upgrades](#7-upgrades), Stellar row of [8](#8-chain-table), [10](#10-failure-messages)                                |
| Cookit-labs/intent-stellar-contracts#7 Spending limits and agent session keys on the Soroban account | [3 Policies](#3-policies), [4 Sessions](#4-sessions-agent-session-keys), [10](#10-failure-messages)                                                                          |
| Cookit-labs/intent-stellar-contracts#8 Account factory and predictable addresses on Stellar          | [6 Address derivation](#6-address-derivation)                                                                                                                                |
| Cookit-labs/Intent#204 Account service and the `packages/accounts` SDK                               | [3.1 Units](#31-units-and-how-usd-becomes-an-asset-amount), [6.3](#63-rules), [9 Cross-chain consistency](#9-cross-chain-consistency), [11](#11-how-this-maps-onto-the-code) |
| Cookit-labs/Intent#205 Fee sponsorship for smart accounts                                            | Deployment timing in [6](#6-address-derivation), Stellar fees in [8](#8-chain-table)                                                                                         |
| Cookit-labs/Intent#207 Mobile onboarding: create passkey, account and recovery                       | [2 Signers](#2-signers), [5.2](#52-if-every-passkey-is-lost)                                                                                                                 |
| Cookit-labs/Intent#209 Let agents act through session keys, inside the user's limits                 | [4.3](#43-grant-use-and-revoke), [4.4](#44-what-the-user-sees-before-approving)                                                                                              |

## 13. Open questions

For the blockchain lead and the CTO to settle in review:

1. **Default daily limit.** $500 is a guess at what a Nigerian neobank user moves in a day. Product
   should confirm, possibly per corridor.
2. **Raise delay of 24 hours and recovery and upgrade delays of 48 hours.** Long enough for a user
   to notice, short enough not to strand them. Confirm.
3. **Recovery revoking Sessions.** Safer, but a user who recovers loses their automatic payments
   until they approve them again. Confirm this trade.
4. **Avalanche ACP-204.** Record the C-Chain mainnet activation block and move Avalanche to
   supported.
5. **NEAR.** Measure the gas cost of P-256 verification in a Wasm contract before choosing an
   approach.
