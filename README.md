# THE ZAGA

A lightweight, responsive everyday assistant with a local task list and an indicative forex watchlist.

## Run it

Open `index.html` in a modern browser. The task list is stored in that browser on the current device; no account or server is required.

## Publish with GitHub Pages

1. Create a **public** GitHub repository (for example, `the-zaga`).
2. Upload `index.html`, `styles.css`, `app.js`, `.nojekyll`, and the `.github/workflows/pages.yml` workflow to the repository's `main` branch.
3. In the repository, open **Settings → Pages** and set the build and deployment source to **GitHub Actions**.
4. Open the **Actions** tab and wait for **Deploy to GitHub Pages** to finish. The site URL will be `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`.

The workflow also runs on later pushes to `main`, so updates deploy automatically.

## Forex data

The watchlist requests the latest available USD-based reference rates from [open.er-api.com](https://open.er-api.com/) and derives the displayed pairs from them. It checks for updates every 60 seconds, but the provider can update its underlying rates less often. Rates may be delayed and are indicative, not executable prices. The app does not provide investment advice.

## Assistant

The built-in assistant handles quick arithmetic, a small set of common topic prompts, basic task commands, and questions about the displayed forex pairs. It runs locally in the browser and does not send chat messages to an AI service.
