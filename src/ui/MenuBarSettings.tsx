// Settings → Menu bar, in the native Mac app only (Planner Native, ios/Mac): what its menu bar
// item shows and when, the panel's look, and opening at login. The choices live in the Mac app
// (this Mac only, not synced); the page reads and changes them through window.plannerApp.menuBar.
import { useEffect, useState } from 'react';

export interface MenuBarPrefs {
  /** Always, only while a timer runs, or never. */
  show: 'always' | 'timer' | 'off';
  style: 'iconCount' | 'icon' | 'count' | 'next';
  /** A running timer takes the menu bar's place (with "always"). */
  timer: boolean;
  timerName: boolean;
  look: 'auto' | 'solid' | 'glass' | 'smoked';
  login: boolean;
  /** ⌥Space opens the quick box from any app. */
  quickBox: boolean;
}
interface NativeMenuBar { get(): Promise<MenuBarPrefs>; set(p: Partial<MenuBarPrefs>): Promise<MenuBarPrefs> }

export const nativeMenuBar = (): NativeMenuBar | undefined =>
  (window as Window & { plannerApp?: { menuBar?: NativeMenuBar } }).plannerApp?.menuBar;

const SHOW: [MenuBarPrefs['show'], string][] = [['always', 'Always'], ['timer', 'While a timer runs'], ['off', 'Off']];
const STYLE: [MenuBarPrefs['style'], string][] = [['iconCount', 'Icon and count'], ['icon', 'Icon'], ['count', 'Count'], ['next', "What's next"]];
const LOOK: [MenuBarPrefs['look'], string][] = [['auto', 'Glass (smoked in dark mode)'], ['glass', 'Glass'], ['smoked', 'Smoked glass'], ['solid', 'Solid']];

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return <div className="notif-row"><div className="t">{title}{sub && <small>{sub}</small>}</div>{children}</div>;
}

export function MenuBarSection() {
  const native = nativeMenuBar();
  const [p, setP] = useState<MenuBarPrefs | null>(null);
  useEffect(() => { void native?.get().then(setP); }, [native]);
  if (!native) return <><h2>Menu bar</h2><p className="lead">Only in Planner Native, the Mac app with the menu bar.</p></>;
  if (!p) return <h2>Menu bar</h2>;
  const set = (patch: Partial<MenuBarPrefs>) => { setP({ ...p, ...patch }); void native.set(patch).then(setP); };
  return (
    <>
      <h2>Menu bar</h2>
      <p className="lead">Planner's item in the Mac's menu bar: click it for the timer, what's next, today's tasks without a time and a quick-add box. These choices are this Mac's own.</p>
      <div className="nbox">
        <Row title="Show in the menu bar" sub={p.show === 'timer' ? 'Appears when a timer starts, goes when it stops' : p.show === 'off' ? 'Planner keeps running in the background' : undefined}>
          <Seg value={p.show} options={SHOW} onChange={(show) => set({ show })} label="Show in the menu bar" />
        </Row>
        {p.show === 'always' && (
          <Row title="It shows">
            <Seg value={p.style} options={STYLE} onChange={(style) => set({ style })} label="What the menu bar shows" />
          </Row>
        )}
        {p.show === 'always' && (
          <Row title="A running timer" sub="Shows the time left (or so far) instead">
            <button type="button" role="switch" aria-checked={p.timer} aria-label="Show a running timer" className="switch" onClick={() => set({ timer: !p.timer })} />
          </Row>
        )}
        {p.show !== 'off' && (
          <Row title="With what it's on" sub="▶ 18:42 Final Paper">
            <button type="button" role="switch" aria-checked={p.timerName} aria-label="Show what the timer is on" className="switch" disabled={p.show === 'always' && !p.timer} onClick={() => set({ timerName: !p.timerName })} />
          </Row>
        )}
        {p.show !== 'off' && (
          <Row title="Panel">
            <Seg value={p.look} options={LOOK} onChange={(look) => set({ look })} label="Panel look" />
          </Row>
        )}
        <Row title="Quick box" sub="⌥Space from any app: add or find a task, see your day">
          <button type="button" role="switch" aria-checked={p.quickBox} aria-label="Quick box shortcut" className="switch" onClick={() => set({ quickBox: !p.quickBox })} />
        </Row>
        <Row title="Open at login" sub="Starts in the menu bar, without a window">
          <button type="button" role="switch" aria-checked={p.login} aria-label="Open at login" className="switch" onClick={() => set({ login: !p.login })} />
        </Row>
      </div>
    </>
  );
}
