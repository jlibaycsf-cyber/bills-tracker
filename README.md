# Bills tracker

A phone app for card bills, daily spending, income and savings, in Philippine pesos. It works without internet and without an account.

**Privacy:** entries are kept only in the browser storage of the device they were typed on. The app has no server, analytics or outside requests, and its Content Security Policy only lets it talk to its own site. Backups are files that the person saves themselves.

**Install:** open the site in Safari on iPhone and choose Share, then Add to Home Screen. In Chrome on Android, choose Install app.

**Files:** `index.html`, `app.css` and `app.js` are the app, `store.js` keeps the entries, and `sw.js` makes it open offline. There is no build step. After changing any file, raise `VERSION` in `sw.js` so installed copies update.

The Figtree typeface is under the SIL Open Font License, in `fonts/OFL.txt`.
