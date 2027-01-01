# PasteJet

PasteJet is a fast pastebin with syntax highlighting, private links, clipboard sync and real-time collaborative code rooms (CodeLab). It is built with React, Vite, Tailwind CSS and Firebase.

Live app: [https://pastejet.vercel.app](https://pastejet.vercel.app)

## Features

- **Pasting without an account.** Paste code or text, pick a language, attach a file and share a link in seconds.
- **Optional accounts.** PasteJet starts a silent guest session on first load. You only sign in when you want to keep work across devices or see your history in the dashboard. Signing in upgrades the current guest session so pastes created before signing in stay yours.
- **Paste options.** Public or unlisted visibility, password protection, expiry dates and custom links. Expired and password-protected pastes are handled in the viewer.
- **Syntax highlighted viewer.** Language detection, copy and download actions, view counts and a clean reading layout.
- **Dashboard.** Search and filter your pastes, review paste metadata and update your display name.
- **Clipboard sync.** Send text from one device and retrieve it on another with a six-character code. Recent clipboards are stored per account, with an on-device fallback when no cloud session is available.
- **CodeLab rooms.** Shared rooms with live code sync, remote cursors, chat, peer-to-peer audio, code execution, version history and host moderation tools. No account is needed to join or host: a silent guest session is enough. The room workspace pairs a viewport-tall editor card with a sticky Chat and People sidebar, sound cues and unread counts.
- **Room hosting for guests.** Creating a room makes you its host, whether you are a guest or signed in. Hosts can mute everyone, mute one person, remove and unban people, edit room settings, save and restore versions and end the room. Public rooms appear under Open rooms in the lobby, and your own rooms stay under Your rooms.
- **Built-in code runner.** Run supported languages through a configurable execution endpoint and see stdout, stderr and friendly error messages.
- **Dark and light themes.** Theme choice is saved in `localStorage` and applied before the app renders.

## How accounts work

- On first load PasteJet starts a silent Firebase anonymous session, or an on-device guest identity if anonymous auth is unavailable.
- Pasting, viewing, the dashboard, clipboard sync, theme switching and CodeLab all work immediately with no sign-in screen.
- Signing in with Google or GitHub links the account to the current guest user, so existing pastes and clipboards remain owned by you.
- CodeLab rooms use the silent Firebase session. Guests can join rooms, host their own rooms, chat, talk over audio and moderate rooms they created. The local fallback guest, used only when anonymous auth is unavailable, cannot open live rooms.
- A room records its host in `owner_uid`. Legacy rooms without `owner_uid` fall back to matching `created_by` by email for full accounts only.
- Signing out returns to the default no-account experience and starts a fresh guest session.

## Tech stack

- **Frontend:** React 18, Vite 5, React Router 7, Tailwind CSS 3.4
- **Backend services:** Firebase Authentication and Cloud Firestore
- **UI and content:** lucide-react icons, react-syntax-highlighter, Instrument Sans, Instrument Serif and JetBrains Mono
- **Security helpers:** bcryptjs for hashing new paste and room passwords
- **Realtime audio:** WebRTC with Firestore signaling
- **Code execution:** HTTP endpoint, defaulting to `https://pastejetbackend.onrender.com/execute`

## Getting started

### Prerequisites

- Node.js 18 or newer
- npm
- A Firebase project with Authentication and Cloud Firestore enabled

### Setup

1. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/sanjib9090/PasteJet.git
   cd PasteJet
   npm install
   ```

2. Copy `.env.example` to `.env` and fill in the Firebase web app values from **Firebase Console > Project settings > Your apps**:

   ```bash
   cp .env.example .env
   ```

3. Configure Firebase:

   - In **Authentication > Sign-in method**, enable **Google**, **GitHub** and **Anonymous**. Anonymous auth powers the silent guest session. If it is disabled, the app falls back to an on-device guest identity for public pastes.
   - In **Authentication > Settings > Authorized domains**, add `localhost` and your production domain.
   - Create a **Cloud Firestore** database and publish the rules from [`firestore.rules`](firestore.rules).

4. Start the development server:

   ```bash
   npm run dev
   ```

   Open `http://localhost:5173`.

5. Create a production build:

   ```bash
   npm run build
   npm run preview
   ```

## Environment variables

All client environment variables are exposed to the browser. The Firebase web config is public by design and is not a secret; access is controlled by Firestore security rules and Firebase Auth authorized domains. Never commit your `.env` file. It is ignored by git.

| Variable | Required | Purpose |
| --- | --- | --- |
| `REACT_APP_FIREBASE_API_KEY` | Yes | Firebase web app API key |
| `REACT_APP_FIREBASE_AUTH_DOMAIN` | Yes | Firebase Auth domain |
| `REACT_APP_FIREBASE_PROJECT_ID` | Yes | Firestore project ID |
| `REACT_APP_FIREBASE_STORAGE_BUCKET` | Yes | Firebase storage bucket |
| `REACT_APP_FIREBASE_MESSAGING_SENDER_ID` | Yes | Firebase messaging sender ID |
| `REACT_APP_FIREBASE_APP_ID` | Yes | Firebase web app ID |
| `REACT_APP_FIREBASE_MEASUREMENT_ID` | No | Enables Firebase Analytics when supported |
| `VITE_CODE_RUNNER_URL` | No | Overrides the CodeLab execution endpoint. Defaults to `https://pastejetbackend.onrender.com/execute` |

`vite.config.ts` exposes both `REACT_APP_` and `VITE_` prefixes. If required Firebase variables are missing, the app shows a setup screen instead of booting.

## Firebase setup

### Authentication

Enable the Google, GitHub and Anonymous providers. Anonymous auth powers the silent guest session used for public pastes and CodeLab rooms, including guest hosting. For GitHub sign-in, make sure the OAuth app is configured in the Firebase console and the provider can read the account email address. Guests have no email, so their room member documents are keyed by anonymous uid instead.

Sign-in on `pastejet.vercel.app` and in local development uses the app origin for the Firebase auth handler instead of `<project>.firebaseapp.com`. `vercel.json` reverse proxies `/__/auth/*` to Firebase, and `src/firebase.js` points `authDomain` at `pastejet.vercel.app` for those origins. Production sign-in always uses a full-page redirect through this same-origin handler, so it does not depend on popups or shared third-party storage on phones or desktop. Local development and preview hosts keep the popup-first flow with a redirect fallback.

Both OAuth clients must allow `https://pastejet.vercel.app/__/auth/handler` as a redirect or callback URL:

- Google Cloud Console > APIs & Services > Credentials > OAuth 2.0 Client IDs > the Firebase web client: add `https://pastejet.vercel.app/__/auth/handler` under Authorized redirect URIs.
- GitHub > Settings > Developer settings > OAuth Apps > the PasteJet app: set Authorization callback URL to `https://pastejet.vercel.app/__/auth/handler`.

### Firestore rules

The repository ships a complete ruleset in [`firestore.rules`](firestore.rules). It covers:

- Pastes: public reads, owner writes, and a narrow view-counter increment that can only change `views` by one.
- Users: each account can only read and write its own profile document.
- Clipboards: public retrieval by code, owner writes, creates tied to the signed-in user.
- Rooms: live-session reads, create allowed for any live session including anonymous guests, host ownership through `owner_uid`, owner-controlled settings, and member code edits restricted to the `content` field.
- Room subcollections: messages, members, presence, cursors, WebRTC signaling, execution results and version history, each with rules for who may read, create or delete.

Publishing to Vercel only ships the client code. It does not publish Firestore rules. After pulling changes to `firestore.rules`, publish them from **Firebase Console > Firestore Database > Rules**, or with the Firebase CLI if you use it:

```bash
firebase deploy --only firestore:rules
```

No composite indexes are required. All queries use single-field filters (`created_by`, `custom_url`, `clipboard_id`, `is_active`, `to`) that Firestore indexes automatically.

### Security notes and limits

- Paste and room passwords are hashed with bcrypt before they are stored. Older plaintext fields are still verified for compatibility, and room settings migrate a legacy password to a bcrypt hash when the owner saves settings.
- Password checks for pastes and rooms happen in the browser. Firestore rules cannot verify a bcrypt hash, so password protection and the room `isPrivate` flag are access barriers in the app, not encryption. Anyone with direct database access under a signed-in account can still bypass the client check. Do not store secrets or sensitive data in pastes or rooms.
- CodeLab rooms are readable by live Firebase sessions that know the room code, including anonymous guest sessions. The private flag hides a room from the lobby and requires the room code plus password or an invite to join through the app.
- WebRTC audio is peer-to-peer. Firestore is only used for presence and signaling, and microphone permission is required.
- Code execution sends the current room code to the configured runner endpoint. Review that service's privacy and retention behavior before using it with sensitive code.
- The Firebase web config in `.env` is expected to be public. Do not put private API keys, service account credentials or admin tokens in this repository or in any `VITE_` or `REACT_APP_` variable.

## CodeLab details

- Room codes are six characters from an unambiguous alphabet and are used in `/codelab?room=CODE` links.
- Shared code syncs after a short debounce. Pending edits are flushed when leaving the room, with automatic retries on failure.
- Code, paste and clipboard payloads are capped around 900 KB to stay inside the 1 MiB Firestore document limit.
- Languages with a configured runner version can be executed from the editor with the Run button or `Ctrl+Enter` / `Cmd+Enter`. HTML, CSS and other edit-only languages stay editable without a run action.
- Anyone with a live session can host. Hosts are tracked by `owner_uid`, so a guest who creates a room keeps full host powers until that browser session ends. Sign in with Google or GitHub to keep hosting across devices.
- Owners can save manual version snapshots, restore older versions, mute one person or everyone, remove and unban people, change room settings and end the room.
- CodeLab exits the room for members removed by the owner and for everyone when the owner ends a room. Removed people cannot rejoin until the host unbans them. Stale cursors and old presence entries are ignored.
- The lobby lists your hosted and joined rooms under Your rooms and public rooms under Open rooms. Join and Host cards sit side by side, and guests can edit their display name from the identity pill or the People tab.
- The workspace uses a slim header toolbar, a viewport-tall editor with a collapsible output panel and status bar, and a sticky Chat and People sidebar. Sound cues play for joins, leaves and new messages from others, and can be turned off from the header. Unread chat messages are counted while another tab is open.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint with the repository config |

## Project structure

```text
PasteJet/
├── public/                   Static icons
├── src/
│   ├── components/
│   │   ├── ui/               Shared UI primitives
│   │   ├── CodeBlock.jsx     Syntax highlighted code viewer
│   │   ├── Layout.jsx        App shell, navigation and theme toggle
│   │   ├── Login.jsx         Optional sign-in page
│   │   └── Logo.jsx          Logo mark and wordmark
│   ├── context/
│   │   └── AuthContext.jsx   Guest sessions, sign-in, sign-out and profile refresh
│   ├── hooks/
│   │   └── useRoomAudio.js   Presence, mute state and WebRTC audio for CodeLab rooms
│   ├── lib/
│   │   ├── auth.js           Auth helpers and local guest fallback
│   │   ├── clipboard.js      Clipboard helpers and local history storage
│   │   ├── codelab.js        CodeLab languages and room field helpers
│   │   ├── codes.js          Shared six-character code helpers
│   │   ├── dates.js          Date formatting helpers
│   │   ├── languages.js      Paste languages and syntax language mapping
│   │   ├── passwords.js      bcrypt hashing and password verification
│   │   ├── sounds.js         Web Audio cues and sound preference storage
│   │   ├── theme.js          Theme persistence helpers
│   │   ├── user.js           User display and guest helpers
│   │   └── utils.js          Class name helper
│   ├── pages/
│   │   ├── Home.jsx          Paste editor and create flow
│   │   ├── PasteView.jsx     Paste viewer
│   │   ├── Dashboard.jsx     User paste dashboard and profile
│   │   ├── Clipboard.jsx     Cross-device clipboard sync
│   │   ├── CodeLab.jsx       Room lobby and live room logic
│   │   ├── NotFound.jsx      404 page
│   │   └── lab/              CodeLab components (editor, chat, audio, modals)
│   ├── App.jsx               Routes and boot screens
│   ├── firebase.js           Firebase initialization
│   ├── index.css             Theme tokens and Tailwind layers
│   └── main.tsx              React entry point
├── firebase.json             Firebase CLI config for Firestore rules
├── firestore.rules           Firestore security rules
├── vercel.json               SPA rewrites for Vercel
├── vite.config.ts            Vite config and env prefixes
├── tailwind.config.js        Tailwind theme config
├── postcss.config.js         PostCSS config
├── .env.example              Environment variable template
└── package.json              Scripts and dependencies
```

## Routes

| Path | Page |
| --- | --- |
| `/` | Paste editor and landing page |
| `/view/:id` | Paste viewer (ID or custom link) |
| `/dashboard` | Account dashboard |
| `/clipboard` | Clipboard sync |
| `/codelab` | CodeLab lobby and rooms (no account needed) |
| `/codelab?room=CODE` | Direct room link |
| `/login` | Optional sign-in page |

## Deployment

The frontend is set up for Vercel. Pushing to `main` triggers a deployment when the repository is connected to a Vercel project.

1. Import the repository in Vercel.
2. Use `npm run build` as the build command and `dist` as the output directory.
3. Add the environment variables from the table above in **Project Settings > Environment Variables**.
4. `vercel.json` rewrites every route to `/` so client-side routes work on refresh.
5. Publish `firestore.rules` separately in **Firebase Console > Firestore Database > Rules** or with `firebase deploy --only firestore:rules`. A Vercel deployment does not update Firestore rules, and guest room creation fails on production until the rules that allow it are live.

To use a different code runner, deploy an endpoint that accepts `{ language, version, code, input }` as JSON and returns `{ stdout, stderr }`, then set `VITE_CODE_RUNNER_URL` in your environment.

## Contributing

1. Create a feature branch: `git checkout -b feat/your-feature`
2. Commit changes in focused, conventional commits.
3. Open a pull request or merge with `--no-ff` to keep history readable.
4. Run `npm run build` and update `firestore.rules` if you add new collections or fields.

## License

MIT License. See [LICENSE](LICENSE) for details.

## Contact

For issues or feature requests, open a GitHub issue or email [sanjibbarad06@gmail.com](mailto:sanjibbarad06@gmail.com).
