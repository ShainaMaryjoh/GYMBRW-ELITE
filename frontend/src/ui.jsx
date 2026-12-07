import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CircleAlert, Eye, EyeOff, X } from 'lucide-react';
import { getRecoveryStatus } from './recovery-status';

export const dateLabel = (day, options = { month: 'short', day: 'numeric', year: 'numeric' }) =>
  day ? new Date(day.slice(0, 10) + 'T12:00:00').toLocaleDateString(undefined, options) : '';
export const dateShift = (day, days) => {
  const date = new Date(day.slice(0, 10) + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
export const minutes = seconds => Math.round(seconds / 60);
export const clockText = seconds => [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
export const titleCase = value => String(value || '').toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());

export const BRAND_PREFIX = 'GYMBRW - ';
export const BRAND_ELITE = 'ELITE';

export function BrandName() {
  return <>{BRAND_PREFIX}<span className="brand-elite">{BRAND_ELITE}</span></>;
}

export function Brand({ full = true }) {
  return <Link to="/" className="brand" aria-label={BRAND_PREFIX + BRAND_ELITE + ' home'}><img src="/logo.png" alt="" />
    {full && <span><BrandName /></span>}</Link>;
}

export function Alert({ error }) {
  if (!error) return null;
  return <div className="alert" role="alert"><CircleAlert size={17} />{error.message || error}</div>;
}

export function Load({ query, children }) {
  if (query.error && !query.data) return <><Alert error={query.error} /><button onClick={query.reload}>Retry</button></>;
  if (!query.data) return <p className="muted" role="status">Loading…</p>;
  return <>{query.error && <Alert error={query.error} />}{children(query.data)}</>;
}

export function Heading({ title, children, action, back }) {
  return <header className="page-heading">{back && <Link className="back" to={back}><ArrowLeft size={17} /> Back</Link>}
    <div className="heading-row"><div><h1>{title}</h1>{children && <p>{children}</p>}</div>{action}</div></header>;
}

export function Field({ label, error, children, ...props }) {
  return <label className="field"><span>{label}</span>{children || <input {...props} aria-invalid={Boolean(error)} />}{error && <small className="field-error">{error}</small>}</label>;
}

export function Password({ label = 'Password', error, ...props }) {
  const [shown, setShown] = useState(false);
  return <Field label={label} error={error}><span className="password"><input {...props} type={shown ? 'text' : 'password'} aria-invalid={Boolean(error)} />
    <button type="button" className="icon-button" aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}>{shown ? <EyeOff size={19} /> : <Eye size={19} />}</button></span></Field>;
}

export function Button({ primary, busy, children, className = '', ...props }) {
  return <button {...props} disabled={busy || props.disabled} className={(primary ? 'primary ' : '') + className}>{busy ? 'Working…' : children}</button>;
}

export function Dialog({ title, onClose, children, sheet = false, className = '', header }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} aria-label={title} className={sheet ? 'sheet glass ' + className : className} onCancel={e => { e.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="dialog-inner">{header ?? <header className="row spread"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X /></button></header>}{children}</div>
  </dialog>;
}

export function Meter({ value, max }) {
  return <progress value={Math.max(0, Math.min(value, max || 1))} max={max || 1} aria-label="Progress" />;
}

export function Badge({ tier }) {
  const rank = tier || 'E';
  return <span className={'badge tier-' + rank.toLowerCase()}>{rank} Rank</span>;
}

export function Status({ status }) {
  const { id, label, color, Icon, hatched } = getRecoveryStatus(status);
  return <span className={`status ${id}${hatched ? ' recovery-hatch' : ''}`} style={{ '--recovery-color': color }}>
    <Icon size={15} aria-hidden="true" />{label}
  </span>;
}

export function Avatar({ member }) {
  return member.has_avatar ? <img className="avatar" alt={member.full_name} src={'/api/avatars/' + member.id} /> :
    <span className="avatar" aria-hidden="true">{member.full_name?.split(/\s+/).slice(0, 2).map(word => word[0].toUpperCase()).join('')}</span>;
}
