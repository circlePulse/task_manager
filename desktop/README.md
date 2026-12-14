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

## Planner Native (the Swift app, to try alongside this one)

`ios/Mac/` is a native Mac app, built from the Xcode project (`PlannerMac` target in
`ios/project.yml`): the same web build in a WebKit window (`MainWindow.swift`, doing what
`main.cjs` does here), plus a menu bar engine that runs the iPhone app's sync and day rules in the
background (`EngineApp.swift`, `EnginePanel.swift`). It shares the iPhone's source files.

    npm run build          # at the top of the repository: the web build it bundles (dist/)
    cd ios && xcodegen
    xcodebuild -project Planner.xcodeproj -scheme PlannerMac -destination 'platform=macOS' \
      -derivedDataPath build-mac -allowProvisioningUpdates DEVELOPMENT_TEAM=<team> build

The app is `ios/build-mac/Build/Products/Debug/Planner Native.app`. Its shared rule checks: run
`Planner Native.app/Contents/MacOS/Planner Native` with `-checkDays <spec/fixtures/days.json>`
(also `rules.json`, `spans.json`), `-checkFixtures <quick-add.json>` or `-checkReminders
<reminders.json>`.
