import React, { useState } from 'react';
import { Bell, Check, ChevronRight, Medal, ShieldCheck, Trophy } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api, useAction, useData } from './api';
import { Alert, Avatar, Badge, Button, dateLabel, Field, Heading, Load, Meter, titleCase } from './ui';

export function Quests() {
  const quests = useData('/quests');
  const profile = useData('/profile');
  return <>
    <Heading title="Quests & Challenges" action={<Link className="button" to="/leaderboards"><Trophy size={18} /> Leaderboards</Link>}>
      Log progress toward daily activities and earn XP.
    </Heading>
    <Load query={profile}>{data => <section className="glass panel rank-profile">
      <div className="row wrap"><Medal size={26} /><h2>Training Tier</h2><Badge tier={data.rank.tier} /><strong>{data.rank.xp} XP · Level {data.rank.level}</strong></div>
      <p className="muted">{data.rank.next_tier ? data.rank.next_tier + ' unlocks at ' + data.rank.next_workouts + ' eligible workouts after your assessment.' : 'All Training Tiers unlocked.'}</p>
      <Link to="/profile">View Milestones <ChevronRight size={16} /></Link>
    </section>}</Load>
    <Load query={quests}>{list => [
      ['DAILY', 'Daily Quests'], ['WEEKLY', 'Personalized Weekly Challenge'],
    ].map(([recurrence, name]) => <section key={recurrence} className="panel"><h2>{name}</h2>
      <div className="quest-list">{list.filter(quest => quest.recurrence === recurrence)
        .map(quest => <Quest key={quest.id} quest={quest} reload={() => { quests.reload(); profile.reload(); }} />)}</div>
    </section>)}</Load>
  </>;
}

function Quest({ quest, reload }) {
  const action = useAction();
  const [feedback, setFeedback] = useState('');
  return <article className="panel quest-panel">
    <div className="row spread wrap"><h3>{quest.name}</h3><span className="xp-chip">{quest.reward} XP</span></div>
    <p>{quest.progress} of {quest.target} {quest.unit}</p><Meter value={quest.progress} max={quest.target} />
    {quest.completed_at && <p className="row"><Check size={18} /> Completed · {quest.award_state === 'AWARDED' ? '+' + quest.amount + ' XP awarded' :
      quest.award_state === 'CAPPED' ? 'Daily cap reached' : 'Pending review'}</p>}
    {!quest.completed_at && <form className="row wrap" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      action.run(async () => {
        const saved = await api('/quests/' + quest.id, { method: 'PUT', body: { target: Number(form.get('target')), progress: Number(form.get('progress')) } });
        setFeedback(saved.already_awarded ? 'XP already processed.' : saved.state === 'AWARDED' ? '+' + saved.amount + ' XP awarded.' :
          saved.state === 'CAPPED' ? 'Daily cap reached.' : 'Progress saved.');
        reload();
      });
    }}>
      <Field label="Target" type="number" name="target" min="1" max="10000" defaultValue={quest.target} required />
      <Field label={'Progress (' + quest.unit + ')'} type="number" name="progress" min="0" max="100000" defaultValue={quest.progress} required />
      <Button primary busy={action.busy}>Save Progress</Button>
    </form>}
    <Alert error={action.error} />{feedback && <p role="status">{feedback}</p>}
  </article>;
}

export function Leaderboards() {
  const [category, setCategory] = useState('OVERALL');
  const query = useData('/leaderboards?category=' + category);
  return <>
    <Heading title={titleCase(category) + ' Top 10'} back="/quests">Rankings use eligible XP.</Heading>
    <div className="segmented" aria-label="Leaderboard category">
      {['OVERALL', 'TRAINING', 'STRENGTH', 'ENDURANCE'].map(value => <Button key={value} onClick={() => setCategory(value)} aria-pressed={value === category}>{titleCase(value)}</Button>)}
    </div>
    <Load query={query}>{list => list.length ? <>
      <section className="podium" aria-label="Top three">
        {list.slice(0, 3).map(member => <article key={member.id} className={'glass podium-place place-' + member.placement}>
          <div className="placement"><Medal size={20} /> #{member.placement}</div>
          <Avatar member={member} /><h2>{member.full_name}</h2><Badge tier={member.tier} /><p>{member.xp} XP</p>
        </article>)}
      </section>
      {list.length > 3 && <ol className="panel clean leaderboard-list" start="4">
        {list.slice(3).map(member => <li key={member.id}><span className="placement">#{member.placement}</span><strong>{member.full_name}</strong>
          <Badge tier={member.tier} /><span className="score">{member.xp} XP</span></li>)}
      </ol>}
    </> : <p className="muted">No eligible XP has been awarded in this category.</p>}</Load>
  </>;
}

export function Notifications() {
  const query = useData('/notifications');
  const navigate = useNavigate();
  const action = useAction();
  return <>
    <Heading title="Notifications" action={<Link className="button" to="/settings">Settings</Link>}>Training reminders, milestones and rewards.</Heading>
    <Alert error={action.error} />
    <section className="panel"><Load query={query}>{list => list.length ? <ul className="clean divider">{list.map(item =>
      <li key={item.id}><button className="notification" onClick={() => action.run(async () => {
        await api('/notifications/' + item.id, { method: 'PATCH' }); navigate(item.href);
      })}><Bell size={18} /><span><strong>{item.message}</strong><small>{new Date(item.created_at).toLocaleString()}</small></span>
        <span className={item.read_at ? 'muted' : 'new'}>{item.read_at ? 'Read' : 'New'}</span><ChevronRight size={16} /></button></li>
    )}</ul> : <p className="muted">No notifications yet.</p>}</Load></section>
  </>;
}

export function Settings({ preferences, onChange, onLogout }) {
  const action = useAction();
  return <>
    <Heading title="Settings">Appearance, accessibility and account.</Heading>
    <section className="panel stack"><h2>Appearance & Accessibility</h2>
      <Field label="Theme"><select value={preferences.theme} onChange={event => onChange({ ...preferences, theme: event.target.value })}>
        <option value="system">System</option><option value="dark">Dark</option><option value="light">Light</option>
      </select></Field>
      <label className="check"><input type="checkbox" checked={preferences.motion} onChange={event => onChange({ ...preferences, motion: event.target.checked })} /> Reduce motion</label>
      <label className="check"><input type="checkbox" checked={preferences.transparency} onChange={event => onChange({ ...preferences, transparency: event.target.checked })} /> Reduce transparency</label>
    </section>
    <section className="panel stack"><h2>Account</h2><Alert error={action.error} />
      <Button busy={action.busy} onClick={() => action.run(onLogout)}>Sign Out</Button>
    </section>
  </>;
}

export function Reviews() {
  const query = useData('/reviews');
  const action = useAction();
  const [selected, setSelected] = useState(null);
  return <>
    <Heading title="Flagged Activity Queue"><ShieldCheck size={17} /> Reviewer access</Heading>
    <Alert error={action.error} />
    <Load query={query}>{list => {
      const review = list.find(item => item.workout_id === selected) || list[0];
      return <div className="split">
        <section className="panel"><h2>Pending Review ({list.filter(item => item.status === 'PENDING').length})</h2>
          {list.length ? <ul className="clean divider">{list.map(item => <li key={item.workout_id}>
            <button className="text-button" onClick={() => setSelected(item.workout_id)}>{item.title}</button>
            <p className="muted small">{item.full_name} · {titleCase(item.status)}</p></li>)}</ul> : <p className="muted">No flagged activity.</p>}
        </section>
        {review && <section className="panel glass"><h2>Evidence · #{review.workout_id}</h2><p>{review.full_name} · {dateLabel(review.workout_day)}</p>
          <p><strong>{review.title}</strong> · {review.elapsed_seconds} seconds</p><p>{review.reason}</p>
          <div className="row wrap">{review.status === 'PENDING' ? ['APPROVED', 'REJECTED'].map(decision =>
            <Button key={decision} busy={action.busy} primary={decision === 'APPROVED'} onClick={() => action.run(async () => {
              await api('/reviews/' + review.workout_id, { method: 'PATCH', body: { decision } }); query.reload();
            })}>{decision === 'APPROVED' ? 'Approve XP' : 'Reject XP'}</Button>) : <p>{titleCase(review.status)}</p>}</div>
        </section>}
      </div>;
    }}</Load>
  </>;
}
