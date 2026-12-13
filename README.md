# THE ZAGA

A lightweight, responsive everyday assistant with a local task list and an indicative forex watchlist.

## Run it

Open `index.html` in a modern browser. The task list is stored in that browser on the current device; no account or server is required.

## Hosting and AI setup

The GitHub Pages copy serves the static frontend. Open-ended AI replies use a Vercel serverless function so the Gemini API key remains on the server and is never exposed in the browser or committed to GitHub.

1. Import this public repository into a Vercel project. Set `ZAGA_ALLOWED_ORIGINS` in Vercel to the comma-separated, exact production origins that will serve the app, for example `https://gibbymrth-droid.github.io,https://the-zaga.vercel.app`. The browser frontend uses the Vercel project's `*.vercel.app` domain for its API.
2. Create a Gemini API key in Google AI Studio and add it in Vercel under **Project Settings → Environment Variables** as `GEMINI_API_KEY`. Never add the key to this repository or send it in chat.
3. Redeploy the Vercel project after adding the key. Keep the GitHub Pages site as the public frontend; its chat requests go to the Vercel function.
4. Gemini processes the recent messages you send to Zaga. Keep sensitive personal information out of chat. The server limits message count and response length; review your Gemini usage limits. The AI endpoint is public, so provider quotas can be consumed by site visitors.

The Vercel API only allows browser requests from the configured app origins. The endpoint uses Google Gemini 2.5 Flash for open-ended questions. Task-list commands, arithmetic, and direct watchlist quotes continue to be handled by the app.

## Publish with GitHub Pages

1. Create a **public** GitHub repository (for example, `the-zaga`).
2. Upload `index.html`, `styles.css`, `app.js`, `.nojekyll`, and the `.github/workflows/pages.yml` workflow to the repository's `main` branch.
3. In the repository, open **Settings → Pages** and set the build and deployment source to **GitHub Actions**.
4. Open the **Actions** tab and wait for **Deploy to GitHub Pages** to finish. The site URL will be `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

The workflow also runs on later pushes to `main`, so updates deploy automatically.

## Forex data

The watchlist requests the latest available USD-based reference rates from [open.er-api.com](https://open.er-api.com/) and derives the displayed pairs from them. It checks for updates every 60 seconds, but the provider can update its underlying rates less often. Rates may be delayed and are indicative, not executable prices. The app does not provide investment advice.

## Assistant

The assistant sends open-ended questions and recent conversation context to Google Gemini through the server-side Vercel function. It does not save chat history between page visits. Task-list commands, quick arithmetic, and direct forex quotes remain local; current reference rates may be included in AI requests for market questions.
