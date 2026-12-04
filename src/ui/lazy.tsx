// Heavier screens load on first use: the notes editor, Settings (with the manual), setup and the
// Routine window. This keeps the first load small.
import { lazy } from 'react';

export const TaskPage = lazy(() => import('./TaskPage').then((m) => ({ default: m.TaskPage })));
export const SettingsModal = lazy(() => import('./Settings').then((m) => ({ default: m.SettingsModal })));
export const Setup = lazy(() => import('./Setup').then((m) => ({ default: m.Setup })));
export const HelpModal = lazy(() => import('./Help').then((m) => ({ default: m.HelpModal })));
export const RoutineView = lazy(() => import('./RoutineView').then((m) => ({ default: m.RoutineView })));
export const RoutineModal = lazy(() => import('./RoutineView').then((m) => ({ default: m.RoutineModal })));
