# ArenaRoyale X

Real-money Free Fire tournament web application built with HTML5, CSS3, JavaScript, and Firebase.

## Quick Start

1. **Create Firebase Project**
   - Go to [Firebase Console](https://console.firebase.google.com)
   - Create a new project
   - Enable Authentication (Email/Password)
   - Create Realtime Database
   - Enable Storage
   - Enable Cloud Functions (Blaze plan required)

2. **Configure Firebase**
   - Copy your config from Project Settings → General
   - Update `js/firebase-config.js` with your values

3. **Create First Super Admin**
   - Register a user via `user.html` (mobile + password)
   - In Firebase Console → Realtime Database, go to `users/<your-uid>`
   - Add/edit: `"role": "super_admin"`
   - Or run this in the Console (replace UID):
   ```json
   {"users":{"YOUR_UID":{"role":"super_admin","mobile":"9876543210",...}}}
   ```

4. **Deploy**
   - `cd functions && npm install && npm run deploy`
   - Deploy hosting: `firebase deploy`
   - Deploy rules: `firebase deploy --only database`

5. **Initialize Config**
   - Login to `admin.html`
   - Go to Config and set UPI ID, QR URL (or Storage path), min deposit, flags

## Structure

- `user.html` – Player panel (mobile-first, app-like UI)
- `admin.html` – Admin panel (deposits, withdrawals, config, tournaments, users)
- `js/firebase-config.js` – Firebase credentials (replace with yours)
- `js/auth.js` – Auth module (mobile→email conversion)
- `js/user-app.js` – User panel logic
- `js/admin-app.js` – Admin panel logic
- `functions/` – Cloud Functions (wallet, join tournament)

## Security

- Wallet writes are **blocked** for clients; only Cloud Functions update balances
- Admin panel checks `role === 'super_admin'` before rendering
- Database rules enforce role checks on sensitive paths

## License

Proprietary
