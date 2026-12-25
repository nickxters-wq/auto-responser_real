# Discord Auto-Responder Bot

## Features
- `/autoresponder add` — add a keyword/phrase, response text, optional image, and optional target channel.
- `/autoresponder edit` — update text, channel, or image.
- `/autoresponder remove` — remove a trigger.
- `/autoresponder list` — list configured triggers.
- `/autoresponder enable` / `disable` — turn all rules on/off for this server.
- `/autoresponder test` — send a test response.
- If channel is left blank on add, the trigger works in every text channel in that server.
- Matching is case-insensitive and uses phrase/substring matching.

## Requirements
Node.js 20+, a Discord application/bot, and hosting with persistent storage for the `data/` folder.

## Environment variables
- `DISCORD_TOKEN`: bot token (keep secret).
- `CLIENT_ID`: Application ID from Discord Developer Portal.
- `GUILD_ID`: optional test server ID. Set this to register slash commands quickly to one server. Remove/blank it for global registration.

## Run locally
1. Copy `.env.example` to `.env` and fill values.
2. Install Node.js 20+.
3. Run `npm install`.
4. Run `npm start`.

## Important Discord settings
In Developer Portal → Bot, enable **Message Content Intent**. Invite with `bot` and `applications.commands` scopes. Permissions: View Channels, Send Messages, Attach Files, Read Message History.

## Data persistence
Rules and downloaded images are stored in `data/responses.json` and `data/images/`. Make sure the hosting service keeps the `data/` folder between restarts/redeploys. Back it up occasionally.
