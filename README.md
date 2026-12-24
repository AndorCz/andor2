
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

### Deployment

1. Generate one persistent VAPID key pair per environment with `npx web-push@3.6.7 generate-vapid-keys` in a private terminal. Store the keys securely. Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` as Supabase Edge Function secrets. Use the same public key for the Astro build variable `PUBLIC_VAPID_KEY`. Without it the push controls stay hidden.
2. Generate a random secret with `openssl rand -hex 32`. Save it as `NOTIFY2_SECRET` in Edge Function secrets and as `notify2_secret` in Supabase Vault. Set Vault entry `notify2_url` to the environment's HTTPS function URL ending in `/functions/v1/notify2`. Keep the existing Vault entry `resend` for email. Never commit secrets.
3. Coordinate the switch during a quiet period. Apply [the migration](supabase/migrations/20261224000100_web_push.sql) and immediately deploy with `supabase functions deploy notify2` from the repository root. The trigger and function must match. Notifications can be missed between those steps. The function checks the webhook secret instead of a user JWT.
4. Build and deploy the site over HTTPS. On a test account enable the bell and wait over five minutes without activity. Post as a second player. Check public and private audiences, email delivery, click-through and device opt-out. On iOS launch the site from the Home Screen.
5. Retire the old `notify` and `onesignal` deployments if still present after checking their callers. Revoke any OneSignal credentials previously written to logs.

### Local tests

Run `deno test --allow-env --node-modules-dir=none supabase/functions/notify2/handler_test.ts` with Deno 2. HTTP requests are mocked. Set `PUSH_TEST_PGLITE` to the absolute path of an installed `@electric-sql/pglite/dist/index.js` and run `node --test tests/push-db.test.js` for the isolated migration test.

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
