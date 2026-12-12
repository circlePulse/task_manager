# Planner for the Mac

The web app in its own window, built with Electron. It shows the web app's own build (`../dist`),
served from `planner://app/`, so it works offline and syncs through Supabase as in the browser.

    cd desktop
    npm install
    npm run dev     # build the web app, then open it in a window
    npm run pack    # build Planner.app in release/mac-arm64/

The web build needs the Supabase settings in `../.env.local` (see `../.env.example`).
The icon is rendered from `ios/Planner/AppIcon.icon` with Xcode's `ictool` (`npm run icon`).
The window has no title bar: its buttons sit in the app's top bar (the `mac-app` class, set by
`main.cjs`, gives the bar room for them and makes it drag the window).
The app is signed ad hoc (`identity: "-"`), for running on this Mac.

## Planner Engine (the Swift companion)

`ios/Mac/` is a menu bar app, built from the Xcode project (`PlannerMac` target in
`ios/project.yml`), that runs the iPhone app's sync and day rules on the Mac in the background:
the base for the menu bar, notifications and widgets. It shares the iPhone's source files.

    cd ios && xcodegen
    xcodebuild -project Planner.xcodeproj -scheme PlannerMac -destination 'platform=macOS' \
      -derivedDataPath build-mac -allowProvisioningUpdates DEVELOPMENT_TEAM=<team> build

Its shared rule checks: run `build-mac/Build/Products/Debug/Planner Engine.app/Contents/MacOS/Planner Engine`
with `-checkDays <spec/fixtures/days.json>` (also `rules.json`, `spans.json`), `-checkFixtures
<quick-add.json>` or `-checkReminders <reminders.json>`.
