# advl closet — iPhone app

A Capacitor 9 shell that opens https://advl.studio/closet/ (sign-in, photos and everything else stay as on the web). Bundle id `studio.advl.closet`, iPhone only, portrait. `www/offline.html` shows when there's no connection.

Built and sent to TestFlight by `.github/workflows/closet-app.yml`, started by hand from GitHub Actions (a Mac build machine; no Mac needed). Before the first run:

1. Apple Developer Program (developer.apple.com, $99/year).
2. App Store Connect › Apps › + New App: iOS, name "advl closet", bundle id `studio.advl.closet`.
3. App Store Connect › Users and Access › Integrations › App Store Connect API: a key with the Admin role. Download the .p8 once.
4. GitHub › advl-site › Settings › Secrets and variables › Actions: `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (the whole .p8 text). Never put these in the repo or in chat.
5. Actions › closet app › Run workflow. The build appears in TestFlight (internal testing) after Apple processes it.

Server pieces for later native parts (worker.js): `POST /api/closet/token` returns the session as a bearer token (`Authorization: Bearer …`) for a widget or Share extension; `POST /api/closet/account/delete` {pass} deletes a friend's closet (App Store rule; Ariana's closet can't be deleted this way).

Still to do before friends (external TestFlight): a delete-my-closet row in settings, passphrase recovery, a privacy policy page, a reviewer test account. Later: native widget, Share extension, native notifications (web push doesn't run inside the app).

Local: `npm install`, then `npx -y node@24 node_modules/.bin/cap sync ios` (Capacitor 9 needs Node 24).
