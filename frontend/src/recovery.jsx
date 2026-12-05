import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MuscleMap } from './anatomy';
import { muscleMapSize, muscleRegions } from './muscle-geometry';
import { getRecoveryStatus, RECOVERY_STATUS } from './recovery-status';
import { Button, dateLabel, Field, Load, Status } from './ui';

const allRegions = [...muscleRegions.front, ...muscleRegions.back];

function preferredView(code) {
  return muscleRegions.front.some(region => region.code === code) ? 'front' : 'back';
}

export function Recovery({ data, compact = false, selected, onSelect, days, onDays, volume }) {
  const frame = useRef(null);
  const readout = useRef(null);
  const [side, setSide] = useState(() => preferredView(selected));
  const [regionId, setRegionId] = useState(null);
  const [search, setSearch] = useState('');
  const region = muscleRegions[side].find(item => item.id === regionId && item.code === selected);
  const selectedRegion = region || muscleRegions[side].find(item => item.code === selected);
  const muscle = data.find(item => item.code === selected);
  const recovery = getRecoveryStatus(muscle?.status);
  const term = search.trim().toLowerCase();
  const matches = data.filter(item => item.name.toLowerCase().includes(term) ||
    allRegions.some(area => area.code === item.code && area.label.toLowerCase().includes(term)));
  const statuses = Object.values(RECOVERY_STATUS).filter(item => !compact || item.id !== 'no-data');

  function selectRegion(region) {
    setRegionId(region.id);
    if (search && !matches.some(item => item.code === region.code)) setSearch('');
    onSelect(region.code);
  }

  function switchView(view) {
    if (view === side) return;
    const next = muscleRegions[view].find(item => item.code === selected) ||
      muscleRegions[view].find(item => item.code === (view === 'front' ? 'chest' : 'back'));
    setSide(view);
    selectRegion(next);
  }

  function selectFromList(code) {
    if (!muscleRegions[side].some(item => item.code === code)) setSide(preferredView(code));
    setRegionId(null);
    onSelect(code);
  }

  if (!data.length) return <p className="muted" role="status">No muscle groups are available.</p>;

  return <div className={'recovery' + (compact ? ' compact' : '')} ref={frame}>
    <div className="recovery-model">
      <div className="segmented anatomy-views" role="group" aria-label="Anatomy view">
        <Button type="button" aria-pressed={side === 'front'} onClick={() => switchView('front')}>Front</Button>
        <Button type="button" aria-pressed={side === 'back'} onClick={() => switchView('back')}>Back</Button>
      </div>
      <MuscleMap key={side} id={compact ? 'today-muscle-map' : 'explorer-muscle-map'} data={data} side={side} selected={selected} onSelect={selectRegion} />
    </div>
    <div className="stack recovery-details">
      <div className="panel glass muscle-detail muscle-readout" ref={readout} aria-live="polite" aria-atomic="true"
        style={{ '--recovery-color': recovery.color }}>
        <div className="row spread wrap">
          <h3>{region?.label || muscle?.name || 'Muscle recovery'}</h3>
          <Status status={recovery.label} />
        </div>
        {region && muscle && region.label !== muscle.name && <p className="muted small">Tracked as {muscle.name}</p>}
        <p>{muscle?.reason || 'No recovery data is available for this muscle.'}</p>
        {!compact && muscle?.last_trained && <p className="muted small">Last trained <time dateTime={muscle.last_trained}>{dateLabel(muscle.last_trained)}</time></p>}
      </div>
      <ul className="clean recovery-legend" aria-label="Recovery status legend">
        {statuses.map(item => <li key={item.id}><Status status={item.label} /></li>)}
      </ul>
      {!compact && <>
        <div className="stack muscle-picker">
          <Field label="Find a muscle" type="search" value={search} onChange={event => setSearch(event.target.value)} />
          <div className="muscle-buttons" role="group" aria-label="Muscle groups">
            {matches.map(item => {
              const { label, color, Icon, hatched } = getRecoveryStatus(item.status);
              return <Button type="button" aria-pressed={item.code === selected} aria-description={label} title={label}
                key={item.code} onClick={() => selectFromList(item.code)} style={{ '--recovery-color': color }}>
                <span className={'muscle-status-icon' + (hatched ? ' recovery-hatch' : '')}><Icon size={12} aria-hidden="true" /></span>
                {item.name}
              </Button>;
            })}
            {!matches.length && <p className="muted" role="status">No muscles match your search.</p>}
          </div>
        </div>
        <section className="panel muscle-detail">
          <div className="row spread wrap"><h3>Training Volume</h3><div className="segmented" role="group" aria-label="Training volume period">
            {[7, 30].map(value => <Button key={value} type="button" aria-pressed={days === value} onClick={() => onDays(value)}>{value} days</Button>)}
          </div></div>
          <Load query={volume}>{items => <TrainingVolume muscle={items.find(item => item.code === selected)} days={days} />}</Load>
        </section>
      </>}
    </div>
    <ReadoutConnector frame={frame} readout={readout} region={selectedRegion} />
  </div>;
}

function ReadoutConnector({ frame, readout, region }) {
  const [line, setLine] = useState(null);

  useEffect(() => {
    if (!region) {
      setLine(null);
      return;
    }
    const container = frame.current;
    const panel = readout.current;
    const map = container?.querySelector('.anatomy-stage');
    if (!map || !panel) return;
    function update() {
      const model = map.getBoundingClientRect();
      const card = panel.getBoundingClientRect();
      const matrix = map.getScreenCTM();
      if (!matrix || card.left <= model.right) {
        setLine(null);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const [x, y] = region.anchor;
      const start = new DOMPoint(muscleMapSize.width - x + 5, y).matrixTransform(matrix);
      const sx = start.x - bounds.left;
      const sy = start.y - bounds.top;
      const ex = card.left - bounds.left;
      const ey = card.top - bounds.top + 25;
      const bend = Math.max(sx + 6, model.right - bounds.left - 15);
      const exit = ex - 10;
      const turn = Math.min(Math.abs(ey - sy), 12) * Math.sign(ey - sy);
      setLine({ sx, sy, ex, ey, path: `M${sx} ${sy} H${bend} L${exit} ${sy + turn} V${ey} H${ex}` });
    }

    const observer = new ResizeObserver(update);
    for (const element of [container, map, panel]) observer.observe(element);
    update();
    return () => observer.disconnect();
  }, [frame, readout, region]);

  return line && <svg className="anatomy-connector" width="100%" height="100%" aria-hidden="true">
    <path d={line.path} />
    <circle cx={line.sx} cy={line.sy} r="2" className="connector-marker" />
    <circle cx={line.ex} cy={line.ey} r="2.2" />
  </svg>;
}

function TrainingVolume({ muscle, days }) {
  return <>
    <p><strong>{muscle?.direct || 0} direct</strong> · {muscle?.indirect || 0} indirect sets</p>
    {muscle?.last_trained && <p className="muted">Last trained {dateLabel(muscle.last_trained)}</p>}
    {muscle?.logs?.length ? <ul className="clean divider">{muscle.logs.map(log =>
      <li key={`${log.workout_id || log.workout_day}:${log.name}:${log.direct}`}>
        {log.workout_id ? <Link to={'/workouts/' + log.workout_id + '/summary'}>{log.name}</Link> : log.name} · {log.sets} {log.direct ? 'direct' : 'indirect'}
      </li>)}</ul> : <p className="muted">No working sets in the last {days} days.</p>}
  </>;
}
