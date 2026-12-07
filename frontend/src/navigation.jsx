import React, { useLayoutEffect, useRef } from 'react';
import { Activity, CalendarDays, ClipboardList, Dumbbell, Home } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';

const primary = [
  ['/today', 'Today', Home], ['/plan', 'Plan', ClipboardList], ['/calendar', 'Calendar', CalendarDays],
  ['/progress', 'Progress', Activity], ['/exercises', 'Exercises', Dumbbell],
];

function moveSpotlight(event) {
  if (event.pointerType === 'touch') return;
  const tab = event.currentTarget;
  const { left, top } = tab.getBoundingClientRect();
  tab.style.setProperty('--spotlight-x', `${event.clientX - left}px`);
  tab.style.setProperty('--spotlight-y', `${event.clientY - top}px`);
  tab.dataset.hovered = 'true';
}

function hideSpotlight(event) {
  delete event.currentTarget.dataset.hovered;
}

function animatePress(event) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const surface = event.currentTarget.firstElementChild;
  const transform = getComputedStyle(surface).transform;
  surface.getAnimations().find(animation => animation.id === 'tab-press')?.cancel();
  surface.animate([
    { transform, easing: 'ease-out' },
    { transform: 'scale(.96)', offset: .18, easing: 'ease-out' },
    { transform: 'scale(1.015)', offset: .7, easing: 'ease-in-out' },
    { transform: 'scale(1)' },
  ], { id: 'tab-press', duration: 240 });
}

export function PrimaryNavigation() {
  const { pathname } = useLocation();
  const nav = useRef(null);
  const indicator = useRef(null);

  useLayoutEffect(() => {
    const container = nav.current;
    const line = indicator.current;
    const tabs = container.querySelectorAll('a');

    function placeIndicator() {
      const active = container.querySelector('a[aria-current="page"]');
      if (!active) {
        line.hidden = true;
        return;
      }
      // Layout offsets stay fixed during the press animation on the tab surface.
      line.style.transform = `translate(${active.offsetLeft + 8}px, ${active.offsetTop + active.offsetHeight - 2}px)`;
      line.style.width = `${active.offsetWidth - 16}px`;
      line.hidden = false;
    }

    placeIndicator();
    const observer = new ResizeObserver(placeIndicator);
    observer.observe(container);
    tabs.forEach(tab => observer.observe(tab));
    return () => observer.disconnect();
  }, [pathname]);

  return <nav ref={nav} className="tabs" aria-label="Main navigation">
    {primary.map(([url, label, Icon]) => <NavLink key={url} to={url} onPointerEnter={moveSpotlight} onPointerMove={moveSpotlight}
      onPointerLeave={hideSpotlight} onPointerCancel={hideSpotlight} onClick={animatePress}>
      <span className="tab-surface"><Icon size={18} aria-hidden="true" /><span>{label}</span></span>
    </NavLink>)}
    <span className="tab-indicator" ref={indicator} aria-hidden="true" hidden />
  </nav>;
}
