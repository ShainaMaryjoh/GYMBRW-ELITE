import React, { useState } from 'react';
import { muscleMapSize, muscleRegions } from './muscle-geometry';
import { getRecoveryStatus } from './recovery-status';
import { Alert, Button } from './ui';

const { width, height } = muscleMapSize;
const mirror = `translate(${width} 0) scale(-1 1)`;
const artwork = {
  front: '/GYMBRW_Muscle_Hologram_Front.png',
  back: '/GYMBRW_Muscle_Hologram_Back.png',
};

export function MuscleMap({ id, data, selected, onSelect, side }) {
  const [phase, setPhase] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const statuses = new Map(data.map(item => [item.code, item.status]));
  const regions = muscleRegions[side];
  const ready = phase === 'ready';
  const source = artwork[side] + (attempt ? `?retry=${attempt}` : '');

  return <div className="anatomy-canvas">
    <svg id={id} className="anatomy-stage" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet"
      role="group" aria-label={side === 'front' ? 'Front muscle map' : 'Back muscle map'} aria-busy={phase === 'loading'}>
      <defs>
        <pattern id={id + '-hatch'} width="17" height="17" patternUnits="userSpaceOnUse" patternTransform="rotate(36)">
          <path d="M0 0V17" stroke="#fff0f1" strokeOpacity=".62" strokeWidth="2.1" />
        </pattern>
      </defs>
      <image key={attempt} href={source} width={width} height={height} className="anatomy-decoration" aria-hidden="true"
        onLoad={() => setPhase('ready')} onError={() => setPhase('error')} />
      {ready && <>
        <g aria-hidden="true" className="anatomy-touch-targets">
          {regions.map(region => <g key={region.id} onClick={() => onSelect(region)}>
            <path d={region.contour} /><path d={region.contour} transform={mirror} />
          </g>)}
        </g>
        {regions.map(region => <MuscleRegion key={region.id} id={`${id}-${side}-${region.id}`} mapId={id} region={region}
          status={statuses.get(region.code)} selected={selected === region.code} onSelect={onSelect} />)}
      </>}
    </svg>
    {phase === 'loading' && <p className="anatomy-canvas-message" role="status">Loading muscle map…</p>}
    {phase === 'error' && <div className="anatomy-canvas-message">
      <Alert error="The muscle map artwork could not load." />
      <Button type="button" onClick={() => { setPhase('loading'); setAttempt(value => value + 1); }}>Retry artwork</Button>
    </div>}
  </div>;
}

function MuscleRegion({ id, mapId, region, status, selected, onSelect }) {
  const recovery = getRecoveryStatus(status);
  const ringMask = id + '-ring-mask';

  function choose(event) {
    if (event.type === 'keydown') {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
    }
    onSelect(region);
  }
  return <g id={id} role="button" tabIndex={0} aria-label={region.label} aria-pressed={selected}
    aria-description={recovery.label} data-region={region.id} data-muscle={region.code} data-status={recovery.id}
    style={{ '--recovery-color': recovery.color }}
    className="anatomy-region" onClick={choose} onKeyDown={choose}>
    <title>{region.label} · {recovery.label}</title>
    {selected && <mask id={ringMask} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
      <rect width={width} height={height} fill="white" />
      <path d={region.contour} fill="black" />
    </mask>}
    {['left', 'right'].map(part => <g key={part} transform={part === 'right' ? mirror : undefined}>
      <path id={`${id}-${part}`} className="anatomy-region-fill" d={region.contour} />
      {recovery.hatched && <path d={region.contour} className="anatomy-decoration" fill={`url(#${mapId}-hatch)`} />}
      {selected && <path d={region.contour} className="anatomy-decoration anatomy-selection-ring" mask={`url(#${ringMask})`} />}
      <path d={region.contour} className="anatomy-decoration anatomy-region-edge" />
    </g>)}
  </g>;
}
