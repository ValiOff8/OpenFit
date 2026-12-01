# Body-weight prototype acceptance and architecture

The prototype uses the same OPAQUE library and data format in the browser and in Android WebView. This record covers local acceptance of the body-weight prototype. The next phase keeps the protocol and stored formats at version 1.

## Sign-in with OPAQUE

- **Library.** The lockfile pins `@serenity-kit/opaque 1.1.0`, which implements RFC 9807 on top of `opaque-ke`. The release source declares `opaque-ke` 4.0.0 or later, uses Ristretto255 for the OPRF and uses TripleDH with Ristretto255 and SHA-512 for key exchange. OpenFit delegates the protocol to the library. Vue 3.5.46 uses the same WebAssembly library in the browser and in the .NET MAUI 10.0.110 WebView. The ASP.NET API uses its server functions through a local Node process. [RFC 9807](https://www.rfc-editor.org/info/rfc9807/) · [Library 1.1.0](https://www.npmjs.com/package/@serenity-kit/opaque/v/1.1.0) · [Cipher suite in source](https://github.com/serenity-kit/opaque/blob/ca1cb22f03b9e456159ce367e2975124f87f5ad8/src/lib.rs#L66-L80)
- **Configuration.** Clients use `argon2id-custom` with 65,536 KiB, three iterations and parallelism of 1 for registration and sign-in. The prototype exercised those settings on Android WebView and Chrome. Low-memory devices remain unmeasured. Passwords and recovery codes have separate OPAQUE records. The API passes `userIdentifier` in the form `openfit-v1:<username>:<purpose>`, using `password` or `recovery` as the purpose. OpenFit uses the library's default OPAQUE identities.
- **Server and sessions.** The password and recovery code stay on the client. The client uses the OPAQUE export key to derive the key for the corresponding envelope. After successful authentication the API issues its own random 32-byte bearer token. PostgreSQL stores the token's SHA-256 hash. Sign-in challenges live in memory for two minutes and can be consumed once. A normal session lasts eight hours. A recovery session lasts ten minutes and permits account changes only. The test uses loopback. Deployment uses HTTPS.
- **Account lookup and restart.** The client trims surrounding whitespace and lowercases the username. The API accepts normalized names of 3 to 32 ASCII characters. It sees the name at sign-in and stores the HMAC-SHA-256 of its UTF-8 bytes in PostgreSQL. `OPENFIT_LOOKUP_KEY` (32 bytes) and `OPENFIT_PAKE_SETUP` live outside the database. Keep both when restarting or restoring the same accounts. Check compatibility with registered accounts before changing the OPAQUE configuration, setup or authentication library.

[Client authentication](../client/src/auth.ts) · [Account API](../server/Accounts.cs) · [Node worker](../server/opaque-worker.mjs) · [Server configuration](../server/Infrastructure.cs)

## Data format and local storage

The client generates a random 256-bit data key per account. The browser and Android encrypt and decrypt with Web Crypto. Each write uses AES-256-GCM with a fresh random 96-bit nonce and Web Crypto's default 128-bit authentication tag. Entries and key envelopes use the text format `1.<nonce>.<ciphertext+tag>`. The binary parts use unpadded Base64url. A weight entry's UTF-8 JSON payload contains integer `grams` and an ISO-format UTC timestamp in `measuredAt`. [Web Cryptography API](https://www.w3.org/TR/webcrypto/#aes-gcm)

| Purpose | Key | Additional authenticated data (UTF-8) |
| --- | --- | --- |
| Weight entry | Account data key | `openfit-v1:weight:<account-uuid>:<entry-uuid>` |
| Password or recovery envelope on the server | HKDF-SHA-256 over the corresponding OPAQUE export key, with the account UUID as salt and `openfit-v1:wrap:<purpose>` as info, both encoded in UTF-8 | `openfit-v1:<purpose>:<account-uuid>` |
| Local envelope for offline startup | PBKDF2-SHA-256 over the UTF-8 password, with 600,000 iterations and a random 16-byte salt per local envelope | `openfit-v1:offline:<account-uuid>` |

- **Server data.** Sync and access control use visible account and entry IDs, version numbers, ciphertext lengths, tombstones and operation data. The ciphertext contains the weight and measurement timestamp. The API checks the owning account and the version. During decryption the client verifies the bound account and entry IDs and the payload structure.
- **Offline data.** IndexedDB holds the local envelope, salt, encrypted entries and pending changes. The client stores each queued change with its stable operation ID before upload. It waits for an IndexedDB transaction with `durability: 'strict'` before confirming the change. The service worker caches the app interface only. Opening an account migrates data from the earlier local store to IndexedDB. [IndexedDB durability](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed)
- **Locking.** **Lock** clears the unlocked app state, local session and any password held for reconnecting. On the next start the user must unlock the app again. The encrypted local copy and pending changes stay on the device. An unlocked prototype session stays open until the user locks or closes the app. After an offline unlock, the password stays in memory until a successful sign-in, a rejected sign-in or a manual lock.

[Encryption](../client/src/crypto.ts) · [Local storage](../client/src/vault.ts) · [Database schema](../server/Migrations/001-accounts-and-weight.sql)

## Account recovery and password changes

1. The client generates a recovery code from 32 random bytes and displays it as 43 Base64url characters. During registration or recovery the new code appears before the confirmation request. Save it before confirming.
2. On a new device the old code uses the recovery credential to unlock the same data key. The client creates new envelopes and OPAQUE records for the new password and code. The original data key continues to open existing entries.
3. In one PostgreSQL transaction, the API replaces both credentials, increments the account generation, revokes previous sessions and creates a new normal session. Once the transaction commits, the server rejects the old code and sessions. Cancelling before confirmation leaves the previous credentials valid. If the response is lost after the database commits, reopen the app and sign in with the new password. The new code already displayed is valid.
4. A normal password change requires the current password to authenticate again. It replaces the password credential, keeps the recovery code and data key, and revokes previous sessions.

Recovering old entries requires a password, a recovery code or access to the data key. The operator cannot grant access to existing ciphertext when those are all lost. Decrypted copies and old local data survive server-side revocation. An old code can still open an envelope copied before the code was replaced. Both clients trust the application code they run. JavaScript supplied by the web server can access plaintext and keys in an unlocked browser. [Web Crypto trust model](https://www.w3.org/TR/webcrypto/#security-considerations)

## Acceptance results, 1 December 2026

All five Playwright tests passed. The test environment ran Android 15 (API 35), Android System WebView 124.0.6367.219, Chrome 158.0.8127.88, PostgreSQL 17.12, .NET SDK 10.0.402, Node.js 24.19.0 and Playwright 1.60.0. The suite used generated accounts in `openfit_test` and the loopback API. The emulator ran the installed debug APK.

| Acceptance criterion | Evidence |
| --- | --- |
| Android and the browser can open the same entries. | The Android test logs an entry in the installed app, opens it in Chrome and reads a Chrome edit back in the app. |
| The client rejects corrupted entries and entries presented under the wrong ID. | The browser test supplies synthetic API responses with altered ciphertext and intact ciphertext under a different entry ID. Sync fails in both cases and the previously readable version stays visible. |
| Offline reading and entry capture survive a restart. | The Android app reads existing data after an offline start, edits an entry and creates another. Both changes survive an immediate process stop and appear in Chrome when Android reconnects. The browser test also checks a restart and upload of a queued local change. |
| Retries and conflicts have predictable results. | The browser test retries an identical change and checks that the server version stays the same. Edits to different entries survive. A targeted test creates a version conflict and changes the server version again during resolution. It checks that the second conflict remains visible. |
| Deleted entries can only be restored explicitly. | An offline edit conflicts with a synced deletion. The app shows that the server version was deleted and accepts it only after the user selects it. |
| Password changes, recovery and interruptions preserve access to existing entries. | The tests cover password changes, cancellation before confirmation, recovery in a fresh profile and rejection of the old code and session. A separate test lets the PostgreSQL transaction commit and interrupts the HTTP response. The new code and password still work. The database transaction was reviewed in code. The tests did not inject a failure during the transaction. |
| Other accounts cannot read or modify an account's entries. | A second account receives an empty list. The API rejects an attempted edit with the first account's entry ID and version without exposing the other account's data. The first account can still read its own entry. |
| Stored measurements and data keys stay encrypted. | A local sample logged one synced and one pending entry. The check looked for known weights, measurement timestamps and common plaintext encodings of the test key in the relevant rows (`accounts`, `sessions`, `entries` and `operations`), API request bodies, captured ASP.NET logs and the browser's IndexedDB, local storage, session storage and cache keys. It found none. The client could verify the envelopes and ciphertext with the correct key. The sample covered the inspected log configuration and stores. |

[Android and Chrome test](../tests/android-weight-prototype.spec.ts) · [Browser flow test](../tests/weight-prototype.spec.ts) · [Targeted acceptance tests](../tests/acceptance.spec.ts) · [Setup and test commands](../README.md#test-the-full-flow)

This acceptance run approved the local prototype for step 3. The plan covers operations, public sign-in protections, release delivery and a full backup and restore drill in separate steps.
