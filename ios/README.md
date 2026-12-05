# Planner for iPhone (prototype)

A SwiftUI prototype of the iPhone app, styled like the laptop app (colours and type from
`src/styles/tokens.css`, in `Planner/Theme.swift`), before it gets real data. Sample data lives in
memory (`Planner/Store.swift`) and resets when the app restarts.

    cd ios
    xcodegen          # writes Planner.xcodeproj
    open Planner.xcodeproj

Pick a simulator or your iPhone and press Run. For a phone, choose your team under
Signing & Capabilities the first time.

## Screenshots in the simulator

Debug builds read launch arguments that open a screen without tapping (see `applyShotArguments`
in `Planner/App.swift`):

    xcrun simctl launch --terminate-running-process <device> io.circlepulse.planner -shotTask t1
    xcrun simctl launch --terminate-running-process <device> io.circlepulse.planner -shotDetent large -shotTab 2

`-shotDetent small|medium|large`, `-shotTab 0|1|2` (Today, Timer, More), `-shotTask <id>`,
`-shotTimer <id>` (starts a pomodoro), `-shotWeek YES`, `-shotQuery "<text>"` (types into the
bottom bar). Then
`xcrun simctl io <device> screenshot shot.png`.

## Widgets and the Live Activity

`Widgets/` is the widget extension: the list widget (small Home Screen and the Lock Screen's wide
one) and the timer's Live Activity. The app writes its lists to the shared app group
(`Shared/Glance.swift`); boxes ticked on a widget are applied when the app next opens. Launch a
debug build with `-shotWidgets YES` to see them drawn in the app.
