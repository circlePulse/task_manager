import { useState } from 'react';
import { saveSettings } from '../data/app';
import { ClassesSection, FocusSection, SpacesSection } from './Settings';

const STEPS = ['spaces', 'classes', 'focus'] as const;

/** First run: offer spaces, then classes, then focus hours. Every step can be skipped. */
export function Setup() {
  const [i, setI] = useState(0);
  const finish = () => saveSettings({ setupDone: true });
  const step = STEPS[i];
  return (
    <div className="center">
      <div className="setup">
        <div className="steps" aria-label={`Step ${i + 1} of 3`}>{STEPS.map((s, k) => <i key={s} className={k <= i ? 'on' : ''} />)}</div>
        {step === 'spaces' && <SpacesSection />}
        {step === 'classes' && <ClassesSection />}
        {step === 'focus' && <FocusSection inSetup />}
        <div className="row" style={{ marginTop: 20, justifyContent: 'space-between' }}>
          <button className="btn ghost" onClick={finish}>Skip setup</button>
          <div className="row">
            {i > 0 && <button className="btn" onClick={() => setI(i - 1)}>Back</button>}
            <button className="btn" onClick={() => (i < 2 ? setI(i + 1) : finish())}>Skip this step</button>
            <button className="btn primary" onClick={() => (i < 2 ? setI(i + 1) : finish())}>{i < 2 ? 'Next' : 'Start planning'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
