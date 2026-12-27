# Two-key account for Intent mobile

Status: approved on 2026-12-27, with Turnkey for email recovery. The contracts are built on
`feat/two-key-account` in intent-stellar-contracts and tried on Stellar's test network. The app and server
are not. It changes sections 2, 5 and 13 of [the smart account spec](../../smart-accounts.md).

## Why

Intent mobile is the person's wallet. They should join with Face ID, never see a seed phrase, and not
lose everything to one stolen password. Today a payment needs one passkey. Phones usually sync passkeys
to iCloud or Google, so whoever takes over that account may be able to pay from Intent. Fuse solves
this with two keys and a recovery key. We follow it.

## Goals

- One swipe and one Face ID per payment, with two keys signing behind it.
- A stolen cloud account alone can't move money. Neither can a recovery key, or Intent.
- A person who loses their phone gets back in with their cloud key and a recovery key.

Not goals: chains other than Stellar, shared accounts, hardware wallets as a main key.

**This has failed if** someone can be locked out just for not finishing setup, or if Intent alone can
move money.

## The keys

| Key                       | Where it lives                                                                                                             | Alone, it can                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Cloud key                 | A passkey in iCloud Keychain or Google Password Manager. Opened by Face ID or a fingerprint. This is today's main passkey. | Pay only until the account has two keys, then nothing |
| Phone key                 | Made in the phone's secure chip. Can't be copied or backed up.                                                             | Nothing                                               |
| Recovery key, up to three | An email, a Stellar wallet, or a passkey on another device                                                                 | Nothing                                               |

## How it works

**Joining.** Face ID makes the cloud key. The account address comes from it exactly as now, so the
address scheme doesn't change. The account starts with one key and a low daily limit.

**Turning on two keys.** When the person adds their first recovery key, one transaction adds that key
and the phone key together. From then on every payment needs both. It has to be together: with two keys
and no recovery key, a lost phone would lose the money. After this, the last recovery key can be
replaced but not removed.

**Paying.** The app shows Face ID for the cloud key, then the phone key signs without a second prompt.
Changing limits, recovery keys or agent sessions needs both keys too. Agent sessions work as now.

**Recovering.**

| What happened                        | What gets them back in                           |
| ------------------------------------ | ------------------------------------------------ |
| Lost the phone, or deleted the app   | Cloud key + a recovery key, then a new phone key |
| Lost the cloud account               | Phone key + a recovery key, then a new cloud key |
| New phone, old one still works       | Both keys approve the new phone key. No wait     |
| Lost the phone and the cloud account | Nothing. The app says so before money is added   |

A recovery waits 48 hours, as now, and every contact we have is told. The two current keys together can
cancel it. The wait stays because many people's email and passkeys sit in the same Google or Apple
account, so one break-in could reach both. The app suggests a different email.

Only the phone key can be swapped without a wait. The cloud key always takes a recovery, so a thief who
can unlock the phone can't lock the owner out at once.

## Approaches

1. **One key** (today). Simplest. A stolen cloud account may be enough to pay.
2. **Two keys, on once a recovery key exists.** As Fuse: starts with one, ends with two. **Chosen.**
3. **Two keys from the first second.** Stronger on day one, but a phone lost before recovery is set up
   loses the money.

## What changes

- **Account contract:** the main rule gains the phone key as a second signer; the library already asks
  for every signer on a rule. New call to turn on two keys. Recovery names which key it replaces and
  needs the other key plus a recovery key. Recovery keys can be more than passkeys.
- **New verifier contract** for the phone key, a plain P-256 signature.
- **Factory:** same address scheme. It also gives each account the phone key verifier, so a new one is
  deployed with the new account code.
- **Account server (#204) and sign-in (#206):** store the phone key, and accept two signatures.
- **App:** make and use the phone key (needs a real build, not Expo Go), new recovery choices, recovery
  screens. A second phone can look but not pay until it is approved.

This builds on intent-stellar-contracts#11. It must land before a mainnet factory exists, because a
factory can never change its account code, and it needs an outside security review first.

## To prove first

- One Face ID really covers both keys on a real iPhone and a real Android phone.
- What each phone does to the phone key when the app is deleted. We assume it is lost.

## Who holds the email key

Not Intent. The owner does not want Intent to be a custodian, and the current spec already says Intent
holds no key. An email can't sign, so a specialist company keeps the key and uses it only after the
person proves they own the email. Fuse does this with Turnkey.

- The key must be set up so that only the person can use it, not Intent. Turnkey allows both setups, so
  this has to be checked in the security review.
- It is still only a recovery key. With the company broken into, a thief also needs one of the person's
  two keys, and the 48-hour wait still applies.
- If the company closes or refuses, the two main keys still work and the person can choose another
  recovery key.
- Email is optional. A Stellar wallet or a passkey on another device works without any company.
- A lawyer should confirm that this setup leaves Intent a non-custodian where we operate.
