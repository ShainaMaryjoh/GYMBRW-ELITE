import React from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, CalendarRange, Dumbbell, ScanLine } from 'lucide-react';
import { api, clearToken, useAction } from './api';
import { Alert, Brand, BrandName, Button, Field, Password } from './ui';

const features = [
  [CalendarRange, 'Plan Workouts', 'Build a weekly schedule around your equipment and goals.'],
  [Dumbbell, 'Log Your Training', 'Track sets, reps, effort and personal records.'],
  [Activity, 'Check Muscle Recovery', 'See how recent training affects each muscle group.'],
  [ScanLine, 'Scan Gym Equipment', 'Find compatible exercises and attachments from a QR code.'],
];

export function Landing({ user }) {
  return <div className="public-page landing">
    <header className="public-nav"><Brand /><div className="row">
      <Link className="button quiet" to={user ? '/today' : '/signin'}>{user ? 'Open app' : 'Sign In'}</Link>
      {!user && <Link className="button primary" to="/signup">Create Account</Link>}
    </div></header>
    <main className="landing-main">
      <section className="landing-hero"><div>
        <h1>Your workouts, progress, and recovery in one place.</h1>
        <p>Plan your next session, log your training, and see what’s ready to train. Scan gym equipment to find exercises that fit.</p>
        <div className="row"><Link className="button primary" to={user ? '/today' : '/signup'}>{user ? 'Go to Today' : 'Create Account'}</Link>
          {!user && <Link className="button" to="/signin">Sign In</Link>}</div>
      </div><img src="/logo.png" alt="GYMBRW" className="hero-logo" /></section>
      <section className="feature-grid" aria-label="App features">
        {features.map(([Icon, title, copy]) => <article className="panel" key={title}><Icon size={22} /><h2>{title}</h2><p>{copy}</p></article>)}
      </section>
    </main>
    <footer className="public-footer"><BrandName /></footer>
  </div>;
}

const modes = {
  signup: ['Create your account.', 'Start with a fitness assessment to personalize your plan.', 'Create Account'],
  signin: ['Welcome back.', 'Sign in to continue your training.', 'Sign In'],
  forgot: ['Reset your password.', 'Enter your email to request a reset link.', 'Send Reset Link'],
  reset: ['Choose a new password.', 'Enter a new password for your GYMBRW account.', 'Save Password'],
};

export function AuthForm({ mode, user, onLogin }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const action = useAction();
  const [success, setSuccess] = React.useState(false);
  const [title, subtitle, button] = modes[mode];
  if (user && ['signin', 'signup'].includes(mode)) return <Navigate replace to={mode === 'signup' && !user.assessed ? '/assessment' : '/today'} />;

  function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (mode === 'reset') body.token = params.get('token');
    action.run(async () => {
      const result = await api('/auth/' + mode, { method: 'POST', body });
      if (mode === 'forgot') return setSuccess(true);
      if (mode === 'reset') return navigate('/signin', { replace: true });
      clearToken();
      onLogin(result);
      navigate(mode === 'signup' ? '/assessment' : '/today', { replace: true });
    });
  }

  const errors = action.error?.fields;
  return <div className="public-page auth">
    <main className="auth-card panel"><Brand /><h1>{title}</h1><p className="muted">{subtitle}</p>
      <form className="stack" onSubmit={submit}>
        <Alert error={action.error} />
        {mode === 'signup' && <Field label="Full name" name="fullName" autoComplete="name" required maxLength="100" error={errors?.fullName} />}
        {mode !== 'reset' && <Field label="Email address" name="email" type="email" autoComplete="email" required maxLength="254" error={errors?.email} />}
        {mode !== 'forgot' && <Password name="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required
          minLength={mode === 'signin' ? undefined : 10} maxLength={72} error={errors?.password} />}
        {mode === 'signin' && <Link className="small align-right" to="/forgot-password">Forgot Password?</Link>}
        {success ? <p role="status">If the account exists, it will receive a reset link.</p> : <Button primary busy={action.busy}>{button}</Button>}
      </form>
      <p className="muted">{mode === 'signin' ? <>New here? <Link to="/signup">Create Account</Link></> : <Link to="/signin">Back to Sign In</Link>}</p>
    </main>
  </div>;
}
