# NEXA MD Pairing Website — Vercel deployment

This package hosts the existing NEXA MD public website on Vercel. WhatsApp/Baileys, customer sessions, and the database remain on BWM/Pterodactyl.

## Deploy
1. Import this folder/ZIP into a new Vercel project (or upload it using the Vercel dashboard).
2. Set the project framework preset to **Other** and leave the build command empty.
3. In Vercel → Project → Settings → Environment Variables, add:
   - `NEXA_BACKEND_URL` = `http://panel.bwmxmd.co.ke:27219`
4. Redeploy after saving the environment variable.
5. Open the deployed Vercel URL and test the Pair page.

## Important
- The Vercel frontend uses a server-side proxy for only `/api/public/*`; it does not expose the admin API.
- The proxy forwards pairing requests to BWM. Keep the NEXA server online.
- Do not put WhatsApp session files, database files, `.env`, admin passwords, or API keys in this Vercel project.
- This package does not move the bot to Vercel. It only hosts the public pairing website.
- If the BWM host changes, update `NEXA_BACKEND_URL` and redeploy.

## Troubleshooting
- `NEXA_BACKEND_URL is not configured`: add the environment variable exactly as shown and redeploy.
- `502 NEXA MD backend is unavailable`: check that BWM server is online and `http://panel.bwmxmd.co.ke:27219/api/public/config` responds.
- If pairing is rejected by the backend, verify the current NEXA bot build still exposes `/api/public/*` routes.
