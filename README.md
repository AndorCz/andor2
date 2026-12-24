
# Andor2

Andor2 is a comprehensive web application for playing tabletop role-playing games (TTRPGs) online. It supports multiple game systems and provides a full-featured platform for game masters and players to create, manage, and play RPG campaigns collaboratively.

The platform is primarily targeted at Czech-speaking TTRPG players but supports international use with multiple game systems.

## Features

### Core Functionality
- **Authentication**: Email and Google OAuth login
- **Game Management**: Create and manage RPG campaigns
- **Character Management**: Player characters with detailed profiles
- **Game Threads**: Structured game session posts with filtering and whispered posts
- **Dice Rolling**: Integrated 3D dice system with sound effects
- **Interactive Maps**: Upload and manage campaign maps
- **Codex**: Game information database with sections and pages
- **Discussion Boards**: Meta-gaming chat and general discussion threads
- **General Chat**: Real-time messaging
- **Direct Messages**: User-to-user and character-to-character messaging
- **Solo Games**: AI-powered solo adventures
- **User Works**: Community content including short stories, images, and music

### Supported Game Systems
- Dungeons & Dragons 5th Edition (D&D 5e)
- Vampire: The Masquerade 5th Edition
- Dračí doupě 1.6 (Czech system)
- Cyberpunk 2020
- Call of Cthulhu
- Warhammer
- Shadowrun
- Pathfinder
- GURPS
- Fate
- Savage Worlds
- Dungeon World
- And many more...

### AI Integration
- AI Storyteller Assistant for game masters
- Multiple AI providers: OpenAI, Google Gemini, AIML, Replicate, DeepSeek
- Intelligent NPC generation and management

## Tech Stack

### Frontend
- **Astro**: Static site generation and server-side rendering
- **Svelte**: Reactive UI components
- **TipTap**: Rich text editor
- **PixiJS**: Canvas rendering for maps and graphics
- **3D Dice**: WebGL dice rolling simulation

### Backend
- **Astro Server**: API routes and server-side logic
- **Supabase**: PostgreSQL database, authentication, and storage
- **Cloudflare Workers**: Serverless hosting and edge computing

### Development Tools
- **Vite**: Fast build tool and dev server
- **ESLint**: Code linting
- **Prettier**: Code formatting
- **Sentry**: Error monitoring and performance tracking

### Third-party Services
- **Database & Auth**: Supabase
- **Hosting**: Cloudflare Pages/Workers
- **Email**: Resend
- **AI Providers**: OpenAI, Google Gemini, AIML, Replicate, DeepSeek
- **Push Notifications**: Web Push with VAPID via Supabase Edge Functions
- **CAPTCHA**: Cloudflare Turnstile

## Game notifications

The bell controls the game subscription across devices. Enabling it also connects the current browser. Settings can disconnect one browser without changing the games. Signing out disconnects that browser. Notifications open the game thread and omit post content.

### Shared database and preview

The existing `notify` trigger, `get_notification_data` and `notify2` handle email. The separate `notify3` trigger and Edge Function send only Web Push. All games are eligible. Only explicit `subscriptions.web_push` opt-ins count. The old `notification` flag is ignored. Push skips only devices with a visible tab for this game. Tabs renew their visibility every 15 seconds and clear it when hidden. If a browser crashes, the last update expires after 30 seconds. The five-minute activity filter still applies to email. A post from any frontend can trigger delivery, including the live site.

Cloudflare Pages previews on `*.pages.dev` connected to the Andor Supabase project use its public VAPID key. For other hosts set `PUBLIC_VAPID_KEY` at build time. Keep the private key in Edge Function secrets. Each browser origin has its own subscription, so use a stable preview hostname.

### Deployment on a new project

1. Generate a persistent VAPID pair in a private terminal with `npx web-push@3.6.7 generate-vapid-keys`. Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in Supabase Edge Function secrets. Use the same public key for the frontend.
2. Apply [the initial migration](supabase/migrations/20261224121614_web_push.sql) and [the visibility migration](supabase/migrations/20261224130610_push_game_visibility.sql) in order and run `supabase functions deploy notify3`. Leave `notify2` alone. Set `notify3_secret` to a random secret in Vault and `notify3_url` to the project's HTTPS function URL ending in `/functions/v1/notify3`. The RPC checks the webhook secret against Vault. Removing the URL pauses push delivery.
3. Enable the bell on an HTTPS preview, then leave that account inactive for over five minutes. Post as a second player. Check public and private audiences, click-through and device opt-out. On iOS launch the site from the Home Screen.
4. Revoke any previously logged OneSignal credentials and retire unused legacy deployments after checking their callers.

### Local tests

Run `deno test --allow-env --node-modules-dir=none supabase/functions/notify3/handler_test.ts` with Deno 2. HTTP requests are mocked. Set `PUSH_TEST_PGLITE` to the absolute path of an installed `@electric-sql/pglite/dist/index.js` and run `node --test tests/push-db.test.js` for the isolated migration test.

## Getting Started

### Prerequisites
- Node.js (v18 or higher)
- npm or yarn
- Supabase CLI (for local development)

### Installation

1. Clone the repository:
```bash
git clone https://github.com/AndorCz/andor2.git
cd andor2
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables:
Copy `.env` and configure your API keys and secrets. Set `PRIVATE_GEMINI` in your local `.env` and as a Cloudflare runtime secret. Never expose Gemini credentials through public environment variables or client code.

4. Start Supabase locally (optional for development):
```bash
npm run db
```

5. Sync database schema:
```bash
npm run sync
```

6. Start the development server:
```bash
npm run dev
```

The application will be available at `http://localhost:4321`.

## Available Scripts

| Command                   | Description                                      |
| :------------------------ | :------------------------------------------------ |
| `npm install`             | Install dependencies                              |
| `npm run dev`             | Start development server at `localhost:4321`     |
| `npm run build`           | Build production site to `./dist/`                |
| `npm run preview`         | Preview production build locally                  |
| `npm run db`              | Start local Supabase instance                     |
| `npm run functions`       | Serve Supabase Edge Functions locally             |
| `npm run sync`            | Sync database schema with local Supabase          |
| `npm run astro ...`       | Run Astro CLI commands                            |

## Project Structure

```
src/
├── components/          # Reusable Svelte components
├── layouts/            # Astro page layouts
├── lib/                # Utility libraries and stores
├── pages/              # Astro pages and API routes
├── prompts/            # AI system prompts for different games
├── db/                 # Database schema and policies
└── ...

public/                 # Static assets
supabase/              # Supabase configuration and migrations
```

## Contributing

This project is licensed under GPL v3. See `LICENSE.md` for details.

## Deployment

The application is configured for deployment on Cloudflare Pages with Workers. Use `npm run build` to generate the production build, then deploy the `dist/` directory.

For local Cloudflare development:
```bash
npm run dev-cloudflare
```
