# Bills tracker

A phone app for card bills, daily spending, income and savings, in Philippine pesos. It works without internet and without an account.

**Privacy:** entries are kept only in the browser storage of the device they were typed on. The app has no server, analytics or outside requests, and its Content Security Policy only lets it talk to its own site. Backups are files that the person saves themselves.

**Log-in:** the optional lock encrypts entries with AES-GCM. The data key is wrapped by the passcode (PBKDF2) and, if turned on, by a passkey secret released after Face ID or a fingerprint (WebAuthn PRF). A forgotten passcode can't be recovered. Backup files are not encrypted.

**Install:** open the site in Safari on iPhone and choose Share, then Add to Home Screen. In Chrome on Android, choose Install app.

**Files:** `index.html`, `app.css` and `app.js` are the app, `store.js` keeps and encrypts the entries, `theme.js` sets the colors, and `sw.js` makes it open offline. There is no build step. After changing any file, raise `VERSION` in `sw.js` so installed copies update.

The Figtree typeface is under the SIL Open Font License, in `fonts/OFL.txt`.
