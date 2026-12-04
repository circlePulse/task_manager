import { useState } from 'react';
import { googleEnabled, sendMagicLink, signInWithGoogle, signInWithPassword, verifyCode } from '../data/auth';

export function SignInForm() {
  const [mode, setMode] = useState<'password' | 'code'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = (p: Promise<unknown>, after?: () => void) => {
    setErr(''); setBusy(true);
    p.then(() => after?.(), (x) => setErr(x.message)).finally(() => setBusy(false));
  };
  if (mode === 'password') {
    return (
      <>
        <form style={{ display: 'grid', gap: 10 }} onSubmit={(e) => { e.preventDefault(); run(signInWithPassword(email, password)); }}>
          <input className="input" type="email" autoComplete="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
          <input className="input" type="password" autoComplete="current-password" required placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Password" />
          <button className="btn primary" disabled={busy}>Sign in</button>
        </form>
        <button className="btn ghost small" style={{ paddingLeft: 0, marginTop: 6 }} onClick={() => { setErr(''); setMode('code'); }}>Email me a code instead</button>
        {googleEnabled && <button className="btn" style={{ marginTop: 10 }} onClick={() => signInWithGoogle().catch((x) => setErr(x.message))}>Continue with Google</button>}
        {err && <p className="due">{err}</p>}
      </>
    );
  }
  if (sent) {
    return (
      <>
        <p>We emailed <b>{email}</b>. Type the 6-digit code here, or open the link on this device.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); run(verifyCode(email, code)); }}>
          <input className="input" style={{ width: 150, letterSpacing: 4, fontVariantNumeric: 'tabular-nums' }} inputMode="numeric" autoComplete="one-time-code"
            pattern="[0-9 ]{6,8}" maxLength={8} required autoFocus placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Sign-in code" />
          <button className="btn primary" disabled={busy}>Sign in</button>
          <button type="button" className="btn ghost" onClick={() => { setSent(false); setCode(''); }}>Use a different email</button>
        </form>
        <button className="btn ghost small" style={{ paddingLeft: 0 }} disabled={busy} onClick={() => run(sendMagicLink(email))}>Send a new code</button>
        {err && <p className="due">{err}</p>}
      </>
    );
  }
  return (
    <>
      <form className="row" onSubmit={(e) => { e.preventDefault(); run(sendMagicLink(email), () => setSent(true)); }}>
        <input className="input" style={{ flex: 1, minWidth: 200 }} type="email" autoComplete="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
        <button className="btn primary" disabled={busy}>Email me a code</button>
      </form>
      <button className="btn ghost small" style={{ paddingLeft: 0, marginTop: 6 }} onClick={() => { setErr(''); setMode('password'); }}>Use a password instead</button>
      {err && <p className="due">{err}</p>}
    </>
  );
}
