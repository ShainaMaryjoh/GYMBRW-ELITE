import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Activity, Bell, CalendarDays, ClipboardList, Dumbbell, Ellipsis, Home, Settings as Gear, ShieldCheck, Target, Trophy, UserRound } from 'lucide-react';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import './styles.css';
import { api, clearToken, readLocal } from './api';
import { Alert, Brand, Button, Heading } from './ui';
import { AuthForm, Landing } from './public';
import { Plan, Profile, Today } from './planning';
import { WorkoutRoute } from './workouts';
import { Calendar } from './calendar';
import { Progress } from './progress';
import { Equipment, Exercises, Scanner } from './exercises';
import { Leaderboards, Notifications, Quests, Reviews, Settings } from './rewards';

const primary = [
  ['/today', 'Today', Home], ['/plan', 'Plan', ClipboardList], ['/calendar', 'Calendar', CalendarDays],
  ['/progress', 'Progress', Activity], ['/exercises', 'Exercises', Dumbbell],
];
const secondary = [
  ['/profile', 'Profile', UserRound], ['/quests', 'Quests', Target], ['/leaderboards', 'Leaderboards', Trophy],
  ['/notifications', 'Notifications', Bell], ['/settings', 'Settings', Gear],
];
const preferenceKey = 'gymbrw:settings';
const viewerKey = 'gymbrw:session-viewer';

function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  const [preferences, setPreferences] = useState(() => ({ theme: 'system', motion: false, transparency: false, ...readLocal(preferenceKey, {}) }));
  const location = useLocation();
  const navigate = useNavigate();

  function saveUser(viewer) {
    setUser(viewer);
    if (viewer) localStorage.setItem(viewerKey, JSON.stringify(viewer));
    else localStorage.removeItem(viewerKey);
  }

  useEffect(() => {
    api('/auth/me').then(saveUser).catch(error => {
      if (error.status === 401) saveUser(null);
      else {
        const cached = readLocal(viewerKey, null);
        if (cached && !error.status) setUser(cached);
        else setProblem(error.message);
      }
    }).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme = preferences.theme === 'system' ? (media.matches ? 'dark' : 'light') : preferences.theme;
      document.documentElement.dataset.motion = preferences.motion ? 'reduced' : 'normal';
      document.documentElement.dataset.transparency = preferences.transparency ? 'reduced' : 'normal';
    };
    apply();
    localStorage.setItem(preferenceKey, JSON.stringify(preferences));
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [preferences]);
  useEffect(() => { window.scrollTo(0, 0); }, [location.pathname]);

  async function logout() {
    await api('/auth/signout', { method: 'POST' });
    clearToken(); saveUser(null); navigate('/signin', { replace: true });
  }

  const auth = mode => <AuthForm key={mode} mode={mode} user={user} onLogin={saveUser} />;
  const member = loading ? <main className="content"><p role="status">Loading session…</p></main> :
    user ? <Shell user={user} /> : problem ? <main className="content"><Alert error={problem} /><Button onClick={() => window.location.reload()}>Retry</Button></main> :
      <Navigate to="/signin" replace />;

  return <Routes>
    <Route path="/" element={<Landing user={user} />} />
    <Route path="/signup" element={auth('signup')} />
    <Route path="/signin" element={auth('signin')} />
    <Route path="/forgot-password" element={auth('forgot')} />
    <Route path="/reset-password" element={auth('reset')} />
    <Route element={member}>
      <Route path="/today" element={<Today user={user} />} />
      <Route path="/plan" element={<Plan />} />
      <Route path="/calendar" element={<Calendar />} />
      <Route path="/progress" element={<Progress />} />
      <Route path="/exercises" element={<Exercises />} />
      <Route path="/exercises/scan" element={<Scanner />} />
      <Route path="/exercises/equipment/:code" element={<Equipment />} />
      <Route path="/workouts/:id" element={<WorkoutPage user={user} />} />
      <Route path="/workouts/:id/summary" element={<WorkoutPage user={user} summary />} />
      <Route path="/workouts/:id/edit" element={<WorkoutPage user={user} edit />} />
      <Route path="/profile" element={<Profile user={user} onUser={saveUser} />} />
      <Route path="/assessment" element={<Profile key="assessment" user={user} onUser={saveUser} assessment />} />
      <Route path="/quests" element={<Quests />} />
      <Route path="/leaderboards" element={<Leaderboards />} />
      <Route path="/notifications" element={<Notifications />} />
      <Route path="/settings" element={<Settings preferences={preferences} onChange={setPreferences} onLogout={logout} />} />
      <Route path="/reviews" element={user?.role === 'REVIEWER' ? <Reviews /> : <Heading title="Reviewer access required" back="/today" />} />
    </Route>
    <Route path="*" element={<Heading title="Page not found" back="/" />} />
  </Routes>;
}

function WorkoutPage(props) {
  const location = useLocation();
  return <WorkoutRoute key={location.pathname} {...props} />;
}

function Shell({ user }) {
  const [more, setMore] = useState(false);
  const location = useLocation();
  useEffect(() => { setMore(false); }, [location.pathname]);
  const extra = user.role === 'REVIEWER' ? [...secondary, ['/reviews', 'Activity Reviewer', ShieldCheck]] : secondary;
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header className="app-header glass">
      <div className="header-inner">
        <Brand />
        <nav className="tabs" aria-label="Main navigation">{primary.map(([url, label, Icon]) =>
          <NavLink to={url} key={url}><Icon size={18} /> <span>{label}</span></NavLink>)}</nav>
        <div className="top-actions">
          <Link to="/notifications" className="icon-button" aria-label="Notifications"><Bell size={21} /></Link>
          <div className="more-menu"><Button aria-expanded={more} aria-controls="more-links" className="icon-button" aria-label="More pages" onClick={() => setMore(!more)}><Ellipsis /></Button>
            {more && <nav className="glass menu" id="more-links" aria-label="More pages">{extra.map(([url, label, Icon]) =>
              <NavLink to={url} key={url}><Icon size={18} /> {label}</NavLink>)}</nav>}</div>
        </div>
      </div>
    </header>
    <main className="content" id="main"><Outlet /></main>
  </>;
}

createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(async () => {
    const worker = (await navigator.serviceWorker.ready).active;
    const assets = performance.getEntriesByType('resource').map(entry => entry.name);
    worker?.postMessage({ assets });
  }).catch(error => console.warn('Could not cache the offline app shell.', error.message));
}
