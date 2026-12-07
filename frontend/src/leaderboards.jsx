import React, { useState } from 'react';
import { ArrowRight, Medal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useData } from './api';
import { Alert, Avatar, Badge, Button, Heading, titleCase } from './ui';
import './leaderboards.css';

const categories = ['OVERALL', 'TRAINING', 'STRENGTH', 'ENDURANCE'];
const numberFormat = new Intl.NumberFormat();

function MemberPhoto({ member }) {
  return <span className="leader-photo" aria-hidden="true"><Avatar member={member} /></span>;
}

function animateRowTap(event) {
  if (event.pointerType !== 'touch' || document.documentElement.dataset.motion === 'reduced'
    || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const row = event.currentTarget;
  const transform = getComputedStyle(row).transform;
  row.getAnimations().find(animation => animation.id === 'leaderboard-tap')?.cancel();
  row.animate([
    { transform, easing: 'ease-out' },
    { transform: 'scale(.985)', offset: .25, easing: 'ease-out' },
    { transform: 'scale(1)' },
  ], { id: 'leaderboard-tap', duration: 180 });
}

function Podium({ leaders, viewerId }) {
  return <section className="podium" aria-label="Top three">
    {leaders.map(member => {
      const isViewer = member.id === viewerId;
      return <article key={member.id} className={'podium-place place-' + member.placement}>
        <span className="leader-placement"><Medal size={17} aria-hidden="true" /> #{member.placement}</span>
        <MemberPhoto member={member} />
        <h2>{member.full_name}</h2>
        <div className="leader-badges"><Badge tier={member.tier} />{isViewer && <span className="leader-you">You</span>}</div>
        <span className="leader-xp"><strong>{numberFormat.format(member.xp)}</strong> XP</span>
      </article>;
    })}
  </section>;
}

function Rankings({ leaders, viewerId }) {
  return <section className="panel leaderboard-rankings" aria-labelledby="leaderboard-rankings-title">
    <h2 id="leaderboard-rankings-title">Rankings</h2>
    <ol className="clean leaderboard-list" start={4} role="list">
      {leaders.map(member => {
        const isViewer = member.id === viewerId;
        return <li key={member.id} className="leaderboard-row" data-viewer={isViewer || undefined} onPointerUp={animateRowTap}>
          <span className="leader-placement">#{member.placement}</span>
          <MemberPhoto member={member} />
          <strong className="leader-name">{member.full_name}</strong>
          <div className="leader-badges"><Badge tier={member.tier} />{isViewer && <span className="leader-you">You</span>}</div>
          <span className="leader-xp">{numberFormat.format(member.xp)} XP</span>
        </li>;
      })}
    </ol>
  </section>;
}

function YourProgress({ member, category }) {
  const fromWorkouts = category === 'TRAINING' || category === 'OVERALL';
  return <section className="panel leaderboard-progress" aria-labelledby="leaderboard-progress-title">
    <h2 id="leaderboard-progress-title">Your Progress</h2>
    <div className="leaderboard-progress-details">
      <MemberPhoto member={member} />
      <div className="leader-progress-identity"><strong>{member.full_name}</strong><Badge tier={member.tier} /></div>
      <div className="leader-xp"><strong>{numberFormat.format(member.xp)}</strong> {titleCase(category)} XP</div>
    </div>
    <div className="row spread wrap">
      <p>{member.xp_to_top_ten == null ? 'Earn eligible XP to claim an open spot.' :
        <><strong>{numberFormat.format(member.xp_to_top_ten)} XP</strong> to enter the Top 10 at the current scores.</>}</p>
      <Link className="button primary" to={fromWorkouts ? '/plan' : '/quests'}>
        {fromWorkouts ? 'Log a Workout' : 'View Quests'} <ArrowRight size={17} aria-hidden="true" />
      </Link>
    </div>
  </section>;
}

export function Leaderboards() {
  const [category, setCategory] = useState('OVERALL');
  const { data, error, reload } = useData('/leaderboards/standings?category=' + category);
  return <>
    <Heading title="Leaderboards" back="/quests">Top 10 by eligible XP.</Heading>
    <div className="leaderboard-categories" role="group" aria-label="Leaderboard category"
      style={{ '--category-index': categories.indexOf(category) }}>
      <span className="leaderboard-category-indicator" aria-hidden="true" />
      {categories.map(value => <Button key={value} onClick={() => setCategory(value)} aria-pressed={value === category}>{titleCase(value)}</Button>)}
    </div>
    {error && <div><Alert error={error} /><Button onClick={reload}>Retry</Button></div>}
    {data ? <div className="leaderboard-results" key={data.category} aria-label={titleCase(data.category) + ' standings'} role="region">
      {data.leaders.length ? <Podium leaders={data.leaders.slice(0, 3)} viewerId={data.viewer_id} /> :
        <p className="panel muted leaderboard-empty">No eligible XP has been awarded in this category.</p>}
      {data.progress && <YourProgress member={data.progress} category={data.category} />}
      {data.leaders.length > 3 && <Rankings leaders={data.leaders.slice(3)} viewerId={data.viewer_id} />}
    </div> : !error && <p className="panel muted leaderboard-loading" role="status">Loading {titleCase(category)} standings…</p>}
  </>;
}
