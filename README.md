# Econ Sprint

Open `index.html` for the standalone study app. It saves progress in the current browser and runs offline.

## Deploy on Coolify

Use the **Docker Compose** build strategy from this repository. Set the base directory to `/` and the Compose location to `/compose.yaml`. Assign the app’s usual HTTPS domain to the `studyhelper` service on port `3000`. Use the same domain and Coolify resource for future deployments. The Compose config mounts the managed `econ-sprint-progress` volume at `/data`, where the server saves progress snapshots. [Coolify’s Compose deployment guide](https://coolify.io/docs/docs/applications/builds/docker-compose) · [Coolify’s volume guide](https://coolify.io/docs/core/persistent-storage/storage-mounts/volume-mounts)

From the same browser and URL she already uses, open the deployed app and wait for **Server backup is up to date** in the footer. This copies across existing browser progress. Server copies include practice ratings and the current round, flashcard ratings and round positions, both mock attempts, and appearance. The app identifies each browser with a private cookie. Local records take precedence when present. Missing local records are restored from the matching server copy.

If the app is served statically or the server is temporarily unavailable, practice continues with browser storage. Each browser has its own backup. Deleting both the browser’s site data and its backup cookie removes that browser’s link to the server copy. Keep the named volume attached across deployments.

Keep question IDs and storage keys stable when revising content. Retired question ratings stay in the stored history and are excluded from the displayed scores. Resume skips retired questions in a saved round. Give a new mock paper its own storage key so saved answers remain paired with their questions.
