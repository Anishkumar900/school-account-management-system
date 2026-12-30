import React, { useEffect, useState } from 'react';
import { api, setSession, toast, watchJob } from './api.js';
import { Form, Icon, OtpStatus, PASSWORD_RULE, useJob } from './ui.jsx';

const user = { name: 'username', label: 'Username or email', required: true, autoComplete: 'username', icon: 'user', placeholder: 'Enter your username or email' };
const otp = { name: 'otp', label: 'OTP from email', required: true, inputMode: 'numeric', maxLength: 6, icon: 'mail', placeholder: '6-digit code' };

export default function Login() {
  const [step, setStep] = useState('login');   // login | otp | forgot | reset
  const [data, setData] = useState({});
  const [otpMinutes, setOtpMinutes] = useState(5);   // real value comes from the server (OTP_VALID_MINUTES)
  const [jobId, setJobId] = useState('');       // the email with the code is sent by the server in the background
  const [wait, setWait] = useState(0);           // seconds until "Resend code" works again
  const job = useJob(jobId);
  const post = (path, body) => api('/api/auth/' + path, { method: 'POST', body });

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  // an email that failed can be asked for again at once
  useEffect(() => { if (job?.state === 'FAILED') setWait(0); }, [job]);

  /** The server answers at once; the code email is sent in the background and its progress shows under the code box. */
  function codeOnTheWay(r) {
    setJobId(r.jobId || '');
    setWait(30);
    if (r.jobId) watchJob(r.jobId, r.message);
  }
  async function resend() {
    try { codeOnTheWay(await post(step === 'otp' ? 'login' : 'forgot', data)); }
    catch (e) { toast(e.message, true); }
  }
  const go = (next) => { setJobId(''); setStep(next); };

  const screens = {
    login: {
      title: 'Welcome back', sub: 'Sign in to manage your school', button: 'Sign in',
      fields: [user, { name: 'password', label: 'Password', type: 'password', required: true, autoComplete: 'current-password', placeholder: 'Enter your password' }],
      send: async (v) => {
        const r = await post('login', v);
        if (r.otpRequired) { setData(v); setOtpMinutes(r.otpMinutes || 5); setStep('otp'); codeOnTheWay(r); } else setSession(r);
      },
    },
    otp: {
      title: 'Verify it is you', sub: `We emailed you a 6-digit code. It is valid for ${otpMinutes} minute${otpMinutes === 1 ? '' : 's'}.`, button: 'Verify and sign in', fields: [otp],
      send: async (v) => setSession(await post('login/verify', { ...data, otp: v.otp })),
    },
    forgot: {
      title: 'Forgot password?', sub: 'Enter your username or email and we will send you a code.', button: 'Send code', fields: [user],
      send: async (v) => { const r = await post('forgot', v); setData(v); setStep('reset'); codeOnTheWay(r); },
    },
    reset: {
      title: 'Set a new password', sub: 'Enter the code from your email and choose a new password.', button: 'Change password',
      fields: [otp, { name: 'newPassword', label: 'New password', type: 'password', required: true, placeholder: 'New password', ...PASSWORD_RULE }],
      send: async (v) => { const r = await post('reset', { ...data, ...v }); toast(r.message); go('login'); },
    },
  };
  const s = screens[step];
  return (
    <div className="login">
      <div className="login-art">
        <span className="brand-logo big"><Icon name="mortar" size={34} /></span>
        <h1>School Management System</h1>
        <p>Students, fees, staff, exams and official documents. All in one place.</p>
        <ul>
          <li><Icon name="file" size={16} /> Print-ready marksheets, TCs and salary slips</li>
          <li><Icon name="rupee" size={16} /> Fee tracking with instant search</li>
          <li><Icon name="briefcase" size={16} /> Automatic salary calculation</li>
        </ul>
      </div>
      <div className="login-side">
        <div className="login-card">
          <span className="brand-logo mobile-only"><Icon name="mortar" size={26} /></span>
          <h2>{s.title}</h2>
          <p className="muted">{s.sub}</p>
          {(step === 'otp' || step === 'reset') && <OtpStatus jobId={jobId} />}
          <Form key={step} fields={s.fields} submit={s.button} onSubmit={s.send} />
          {(step === 'otp' || step === 'reset') && (
            <button className="link" disabled={wait > 0} onClick={resend}>{wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}</button>
          )}
          {step === 'login' && <button className="link" onClick={() => go('forgot')}>Forgot password?</button>}
          {step !== 'login' && <button className="link" data-allow onClick={() => go('login')}>← Back to sign in</button>}
        </div>
      </div>
    </div>
  );
}
