# Planner for iPhone (prototype)

The iPhone app, styled like the laptop app (colours and type from `src/styles/tokens.css`, in
`Planner/Theme.swift`). It syncs with the same Supabase records as the web app, following
`spec/SYNC_PROTOCOL.md`: `Planner/Sync/Records.swift` (records, per-field merging, outbox),
`Sync/SyncService.swift` (sign-in, push, pull, Realtime) and `Sync/Codec.swift` (records to the
app's tasks, blocks, classes, events, focus hours and timer, and back, writing only edited fields).

Sync needs `Config/Supabase.xcconfig` (not committed): copy `Config/Supabase.example.xcconfig` and
fill in the web app's Supabase address (without `https://`) and public key.

    cd ios
    xcodegen          # writes Planner.xcodeproj
    open Planner.xcodeproj

Pick a simulator or your iPhone and press Run. For a phone, choose your team under
Signing & Capabilities the first time. The widgets share the app's lists through the app group
`group.io.circlepulse.planner`, which needs a paid developer account: tick it under App Groups for
both the Planner and PlannerWidgets targets once, so Xcode registers it with Apple. From the
command line:

    xcodebuild -project Planner.xcodeproj -scheme Planner -destination 'id=<device id>' \
      -derivedDataPath build -allowProvisioningUpdates DEVELOPMENT_TEAM=<team id> build

## Screenshots in the simulator

Debug builds are built for speed too (`ios/project.yml` says why they stay Debug), so a rebuild takes longer
than it used to.

Debug builds read launch arguments that open a screen without tapping (add `-shotSample YES` for
the built-in sample data instead of the synced records) (see `applyShotArguments`
in `Planner/App.swift`):

    xcrun simctl launch --terminate-running-process <device> io.circlepulse.planner -shotTask t1
    xcrun simctl launch --terminate-running-process <device> io.circlepulse.planner -shotDetent large -shotTab 2

`-shotDetent small|medium|large`, `-shotTab 0|1|2` (Today, Timer, More), `-shotTask <id>`,
`-shotTimer <id>` (starts a pomodoro), `-shotTimerClass <class id>` (a pomodoro on a class, no task),
`-shotTimerFree YES` (a plain timer that isn't tracked), `-shotWeek YES`, `-shotQuery "<text>"` (types into the
bottom bar), `-shotMenus YES` (events that repeat and don't, and a long multi-day task, for the calendar's
hold menus; `UITests/MenuTests.swift` opens each), `-shotToastFor <seconds>` (a message with Undo that
stays that long; `-shotToastTwo YES` gives it two buttons; `UITests/ToastTests.swift` swipes it). Then
`xcrun simctl io <device> screenshot shot.png`.

## Widgets and the Live Activity

`Widgets/` is the widget extension: one widget for each list and layout (`PlannerWidgets.swift`; the
first, `PlannerList`, keeps its settings on the iPhone, for ones already placed; on the Mac it has none,
because on macOS 27 a widget setting that is an `AppEnum` or `AppEntity` always arrives as its default,
while a `String` arrives intact) and the timer's Live Activity. The app writes its lists to the shared app group
(`Shared/Glance.swift`); boxes ticked on a widget are applied when the app next opens. Launch a
debug build with `-shotWidgets YES` to see them drawn in the app. After adding, removing or renaming a
widget, raise `CURRENT_PROJECT_VERSION` in `project.yml`, or the Mac's gallery keeps the old list.

The Live Activity's Pause and Done are toggles, not buttons: iOS shows a toggle's other side at once, and a
button's only once the app has answered. `AppActions.syncActivity` sends each change once, off the main
thread, and the buttons' intents wait for it. `UITests/LiveActivityTests.swift` taps them in the Dynamic
Island and on the Lock Screen.
