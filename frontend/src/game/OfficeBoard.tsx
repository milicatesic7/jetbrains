import { useEffect, useRef, type CSSProperties } from 'react';
import { boosts, bugPosition, motionAt, type Clock, type Game, type Office, type Send } from './state';

export function Mascot({ className = '' }: { className?: string }) {
  return <svg className={'office-mascot ' + className} viewBox="0 0 86 85" aria-hidden="true">
    <ellipse cx="43" cy="76" rx="25" ry="5" fill="#2e1942" opacity=".25"/>
    <path d="M29 61q-5 9-14 10m42-10q4 9 14 10" stroke="#342354" strokeWidth="8" strokeLinecap="round"/>
    <path d="M13 46c-9-8-9-19-4-22 6-4 12 7 16 6m47 15c8-6 10-18 4-21-5-3-11 8-16 6" fill="#ffd8aa" stroke="#342354" strokeWidth="3" strokeLinecap="round"/>
    <path d="M16 37C16 18 31 10 40 10c9 0 15-6 15-8 4 2 7 8 5 14 10 6 14 14 14 25 0 18-13 27-30 27S16 58 16 37Z" fill="var(--office-color, #c7a7ff)" stroke="#342354" strokeWidth="3"/>
    <path d="M34 46q9 12 18 0" fill="#492747"/>
    <ellipse cx="32" cy="35" rx="4" ry="6" fill="#231b37"/><ellipse cx="54" cy="35" rx="4" ry="6" fill="#231b37"/>
    <circle cx="33" cy="33" r="1.3" fill="white"/><circle cx="55" cy="33" r="1.3" fill="white"/>
    <path d="M23 44h5m31 0h5" stroke="#fa7ea5" strokeWidth="4" strokeLinecap="round"/>
  </svg>;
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
    <path d="M382 140h28m-28 10h43m-43 10h20" stroke="#c5baff" strokeWidth="3" strokeLinecap="round"/>
    <path d="M412 176v9m-13 0h26" stroke="#805b80" strokeWidth="5" strokeLinecap="round"/>
    <path d="M74 213q-21-33-4-40 14 3 13 34 1-43 21-41 10 12-16 46" fill="#72a886"/>
    <path d="m67 209 4 25h24l4-25Z" fill="#d78f86"/>
    <ellipse cx="258" cy="234" rx="82" ry="13" fill="#8f65a6" opacity=".16"/>
  </svg>;
}

const anchored = (x: number, y: number) => ({ left: x * 100 + '%', top: y * 100 + '%' });
const syntax = /("(?:[^"]*)"|\b(?:fun|const|for|in|val)\b|\b\w+(?=\())/g;

export function OfficeBoard({ office, game, clock, send }: {
  office: Office; game: Game; clock: Clock; send?: Send;
}) {
  const nodes = useRef(new Map<string, HTMLElement>());
  const mascot = useRef<HTMLDivElement>(null);
  const lines = game.lines ?? [];
  const inspecting = office.effect?.type === 'inspection';
  useEffect(() => {
    let frame = 0;
    function draw() {
      const motion = motionAt(game, clock.now());
      const target = office.effect?.type === 'air_agent' && office.effect.ends_at > motion
        ? office.bugs.find(bug => bug.points && bug.expires_at > motion) : undefined;
      if (mascot.current) {
        const point = target ? bugPosition(target, motion) : {
          x: .5 + .27 * Math.sin(motion / 1950), y: .84 + .03 * Math.sin(motion / 550),
        };
        mascot.current.style.left = point.x * 100 + '%';
        mascot.current.style.top = point.y * 100 + '%';
      }
      for (const bug of office.bugs) {
        const node = nodes.current.get(bug.id);
        if (!node) continue;
        const { x, y } = bugPosition(bug, motion);
        node.style.left = x * 100 + '%';
        node.style.top = y * 100 + '%';
        node.hidden = motion >= bug.expires_at;
        const overCode = bug.points > 0 && lines.some(line =>
          motion < line.expires_at && motion >= line.spawned_at && x >= line.x &&
          x <= line.x + line.width && y >= line.y && y <= line.y + line.height);
        node.classList.toggle('bonus-target', overCode);
      }
      if (game.phase === 'PLAYING') frame = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(frame);
  }, [office, game, clock, lines]);

  const recent = office.feedback[office.feedback.length - 1];
  const pickup = office.pickup;
  const pickupIcon = pickup?.type === 'air_agent' ? <Mascot /> : pickup && boosts[pickup.type].icon;
  return <div className={'office-board' + (send ? ' playable' : '') +
    (office.effect ? ' effect-' + office.effect.type : '')}>
    <Furniture />
    {lines.map(line => <div key={line.id} data-line-id={line.id}
      className={'code-line' + (office.feedback.some(hit => hit.line_id === line.id) ? ' code-hit' : '')}
      style={{ ...anchored(line.x, line.y), width: line.width * 100 + '%', height: line.height * 100 + '%' }}>
      <span className="code-gutter">›</span><code>{line.text.split(syntax).map((part, i) =>
        i % 2 ? <em className={part.startsWith('"') ? 'string' : 'token'} key={i}>{part}</em> : part)}</code>
    </div>)}
    <div ref={mascot} className={'mascot-position' + (recent ? ' celebrating' : '')}>
      <Mascot key={recent?.id} />
    </div>
    {office.bugs.map(bug => {
      const ref = (node: HTMLElement | null) => {
        if (node) nodes.current.set(bug.id, node);
        else nodes.current.delete(bug.id);
      };
      const className = 'office-bug ' + bug.type + (inspecting && bug.points >= 3 ? ' inspected' : '');
      const style = { ...anchored(bug.x, bug.y), '--bug-size': bug.size + 'px' } as CSSProperties;
      const hit = () => send?.('bug:hit', { bugId: bug.id });
      const features = <span className="bug-face"><i /><i /></span>;
      return send ? <button key={bug.id} ref={ref} type="button" className={className} style={style}
        data-bug-id={bug.id} aria-label={'Fix ' + bug.type + ' bug'}
        onPointerDown={event => { if (event.button === 0) hit(); }}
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
    {office.feedback.map(hit => <span key={hit.id} className={'score-pop ' + hit.type + (hit.line_id ? ' bonus' : '')}
      style={anchored(hit.x, hit.y)}>{hit.line_id && <small>CODE FIX! · 3× BONUS</small>}+{hit.points} XP</span>)}
  </div>;
}

