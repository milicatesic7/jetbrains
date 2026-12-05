import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import { boosts, bugPosition, motionAt, type Clock, type Game, type Office, type Send } from './state';
import { AVATARS, isAvatarId } from './identity';
import bugImage from '../images/bug.png';

export function Mascot({ className = '', avatar = 'blue' }: { className?: string; avatar?: string }) {
  const identity = isAvatarId(avatar) ? AVATARS[avatar] : AVATARS.blue;
  return <img className={'office-mascot ' + className} src={identity.image} alt="" />;
}

function Furniture() {
  return <svg className="furniture" viewBox="0 0 540 270" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <path d="M0 193h540" stroke="#49265d" opacity=".16" strokeWidth="3"/>
    <rect x="47" y="45" width="95" height="83" rx="8" fill="#eff0ff" stroke="#9d8caf" strokeWidth="5"/>
    <path d="M94 45v82m-47-42h95" stroke="#9d8caf" strokeWidth="4"/>
    <path d="M53 115q18-34 43 0 20-30 40 1" fill="#b8d7ff"/>
    <path d="M349 200v40m136-40v40" stroke="#805b80" strokeWidth="13" strokeLinecap="round"/>
    <rect x="332" y="185" width="169" height="17" rx="7" fill="#f7d1ab" stroke="#9c7485" strokeWidth="3"/>
    <rect x="371" y="125" width="85" height="52" rx="8" fill="#443453" stroke="#9c7485" strokeWidth="4"/>
    <path d="M412 176v9m-13 0h26" stroke="#805b80" strokeWidth="5" strokeLinecap="round"/>
    <path d="M74 213q-21-33-4-40 14 3 13 34 1-43 21-41 10 12-16 46" fill="#72a886"/>
    <path d="m67 209 4 25h24l4-25Z" fill="#d78f86"/>
    <ellipse cx="258" cy="234" rx="82" ry="13" fill="#8f65a6" opacity=".16"/>
  </svg>;
}

const anchored = (x: number, y: number) => ({ left: x * 100 + '%', top: y * 100 + '%' });
const wallNotes = ['agent.run()', 'bug.fix()', 'code.review()', 'build.success()'];

export function OfficeBoard({ office, game, clock, send }: {
  office: Office; game: Game; clock: Clock; send?: Send;
}) {
  const nodes = useRef(new Map<string, HTMLElement>());
  const board = useRef<HTMLDivElement>(null);
  const mascot = useRef<HTMLDivElement>(null);
  const hitBugs = useRef(new Set<string>());
  const inspecting = office.effect?.type === 'inspection';
  useEffect(() => {
    let frame = 0;
    function draw() {
      const bounds = board.current?.getBoundingClientRect();
      if (!bounds) return;
      const place = (node: HTMLElement, x: number, y: number) => {
        node.style.transform = `translate3d(${x * bounds.width}px, ${y * bounds.height}px, 0) translate(-50%, -50%)`;
      };
      const motion = motionAt(game, clock.now());
      const target = office.effect?.type === 'air_agent' && office.effect.ends_at > motion
        ? office.bugs.find(bug => bug.points && bug.expires_at > motion) : undefined;
      if (mascot.current) {
        const point = target ? bugPosition(target, motion) : {
          x: .5 + .27 * Math.sin(motion / 1950), y: .84 + .03 * Math.sin(motion / 550),
        };
        place(mascot.current, point.x, point.y);
      }
      for (const bug of office.bugs) {
        const node = nodes.current.get(bug.id);
        if (!node) continue;
        const { x, y } = bugPosition(bug, motion);
        place(node, x, y);
        node.hidden = motion >= bug.expires_at;
      }
      if (game.phase === 'PLAYING' || game.phase === 'FINAL_RUSH') frame = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(frame);
  }, [office, game, clock]);

  const recent = office.feedback[office.feedback.length - 1];
  const pickup = office.pickup;
  const pickupIcon = pickup?.type === 'air_agent' ? <Mascot /> : pickup && boosts[pickup.type].icon;
  const notes = wallNotes;
  return <div ref={board} className={'office-board' + (send ? ' playable' : '') +
    (office.effect ? ' effect-' + office.effect.type : '')}>
    <Furniture />
    <div className="office-wall-notes" aria-hidden="true" style={{ '--office-color': office.color } as CSSProperties}>
      {notes.map(line => <span key={line}>{line}</span>)}
    </div>
    <div ref={mascot} className={'mascot-position' + (recent ? ' celebrating' : '')}>
      <Mascot key={recent?.id} avatar={office.avatar} />
    </div>
    {office.bugs.map(bug => {
      const ref = (node: HTMLElement | null) => {
        if (node) nodes.current.set(bug.id, node);
        else nodes.current.delete(bug.id);
      };
      const className = 'office-bug ' + bug.type + (inspecting && bug.points >= 3 ? ' inspected' : '');
      const style = { '--bug-size': Math.max(44, bug.size) + 'px' } as CSSProperties;
      const hit = (event?: PointerEvent<HTMLButtonElement>) => {
        if (hitBugs.current.has(bug.id)) return;
        hitBugs.current.add(bug.id);
        const button = event?.currentTarget;
        button?.classList.add('popping');
        if (button) window.setTimeout(() => button.classList.remove('popping'), 220);
        send?.('bug:hit', { bugId: bug.id });
      };
      const features = <><img className="bug-sprite" src={bugImage} alt="" draggable={false} />
        <small className="bug-points">{bug.type === 'sabotage' ? 'DISTRACTOR' : `+${bug.points}`}</small></>;
      return send ? <button key={bug.id} ref={ref} type="button" className={className} style={style}
        data-bug-id={bug.id} aria-label={bug.type === 'sabotage' ? 'Distractor bug, zero points' : `Fix ${bug.type} bug for ${bug.points} points`}
        onPointerDown={event => { if (event.button === 0) hit(event); }}
        onClick={event => { if (event.detail === 0) hit(); }}>{features}</button> :
        <span key={bug.id} ref={ref} className={className} style={style} data-bug-id={bug.id} aria-hidden="true">{features}</span>;
    })}
    {pickup && (send ? <button className={'office-pickup ' + pickup.type} type="button" style={anchored(pickup.x, pickup.y)}
      aria-label={'Collect ' + boosts[pickup.type].name} title={boosts[pickup.type].name}
      onPointerDown={event => { if (event.button === 0) send('boost:collect', { boostId: pickup.id }); }}
      onClick={event => { if (event.detail === 0) send('boost:collect', { boostId: pickup.id }); }}>
      {pickupIcon}</button> :
      <span className={'office-pickup ' + pickup.type} style={anchored(pickup.x, pickup.y)} title={boosts[pickup.type].name}>
        {pickupIcon}</span>)}
    {office.feedback.map(hit => <span key={hit.id} className={'score-pop ' + hit.type}
      style={anchored(hit.x, hit.y)}>+{hit.points} points</span>)}
  </div>;
}

