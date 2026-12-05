# Planner for the Mac

The web app in its own window, built with Electron. It shows the web app's own build (`../dist`),
served from `planner://app/`, so it works offline and syncs through Supabase as in the browser.

    cd desktop
    npm install
    npm run dev     # build the web app, then open it in a window
    npm run pack    # build Planner.app in release/mac-arm64/

The web build needs the Supabase settings in `../.env.local` (see `../.env.example`).
The icon is rendered from `ios/Planner/AppIcon.icon` with Xcode's `ictool` (`npm run icon`).
The app is signed ad hoc (`identity: "-"`), for running on this Mac.
