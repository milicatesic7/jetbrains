import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import { boosts, bugPosition, motionAt, type Clock, type Game, type Office, type Send } from './state';
import { AVATARS, isAvatarId } from './identity';
import bugImage from '../images/bug.png';

export function Mascot({ className = '', avatar = 'blue' }: { className?: string; avatar?: string }) {
  const identity = isAvatarId(avatar) ? AVATARS[avatar] : AVATARS.blue;
  return <img className={'office-mascot ' + className} src={identity.image} alt="" />;
}

function Architecture() {
  return <>
    <svg className="office-architecture office-architecture-wide" viewBox="0 0 540 270" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <rect x="18" y="12" width="504" height="155" rx="10" fill="#111722" stroke="#aab5ce" strokeOpacity=".16"/>
    <path d="M28 20h484M28 20v8m484-8v8" fill="none" stroke="#c3cce0" opacity=".18" strokeWidth="1"/>
    <path d="M28 130h484" fill="none" stroke="#090e18" opacity=".8" strokeWidth="3"/>

    {/* Integrated ultrawide IDE display */}
    <rect x="143" y="20" width="254" height="101" rx="5" fill="#080c13" stroke="#79869f" strokeOpacity=".48" strokeWidth="1.5"/>
    <rect x="149" y="26" width="242" height="87" rx="2" fill="#111a27"/>
    <path d="M152 28h236" stroke="#35c8ef" opacity=".48" strokeWidth="1.2"/>
    <path d="M157 37h50m-50 5h30m-30 9h68m-68 5h40m-40 9h58m-58 5h27m-27 9h49m-49 5h35m84-47h38m-38 6h48m-48 7h32m-32 7h47m-47 7h28m-28 7h42m-42 7h22" fill="none" stroke="#8796b3" opacity=".34" strokeWidth="1.2"/>
    <path d="M157 37h15m42 18h12m-69 24h18m70-37h9m47 20h12" fill="none" stroke="#9a86ff" opacity=".82" strokeWidth="1.5"/>
    <path d="M168 121v11m204-11v11m-205 1h206" fill="none" stroke="#6e7789" opacity=".62" strokeWidth="3" strokeLinecap="round"/>

    {/* Two compact side displays with restrained IDE and telemetry visuals */}
    <rect x="77" y="43" width="53" height="81" rx="4" fill="#090d14" stroke="#75819a" strokeOpacity=".45" strokeWidth="1.4"/>
    <rect x="82" y="48" width="43" height="70" rx="1" fill="#101a26"/>
    <path d="M87 57h19m-19 5h28m-28 7h15m-15 6h23m-23 6h17m-17 6h27m-27 6h13m-13 6h20m-20 6h15" stroke="#8fa2c0" strokeOpacity=".45" strokeWidth="1.2"/>
    <path d="M87 57h8m-8 18h10m-10 24h7" stroke="#52c8e9" strokeOpacity=".75" strokeWidth="1.5"/>
    <path d="M96 124v9m-13 1h39" stroke="#6e7789" strokeOpacity=".6" strokeWidth="2"/>

    <rect x="410" y="40" width="53" height="84" rx="4" fill="#090d14" stroke="#75819a" strokeOpacity=".45" strokeWidth="1.4"/>
    <rect x="415" y="45" width="43" height="73" rx="1" fill="#101a26"/>
    <path d="M420 54h33m-33 6h23m-23 7h28m-28 7h17m-17 7h32" stroke="#91a2bc" strokeOpacity=".38" strokeWidth="1.2"/>
    <path d="M421 94v14m7-8v8m7-19v19m7-13v13m7-23v23" stroke="#35c8ef" strokeOpacity=".63" strokeWidth="2"/>
    <path d="M429 124v9m-13 1h40" stroke="#6e7789" strokeOpacity=".6" strokeWidth="2"/>

    {/* Floating graphite desk, reflected monitor light, and compact keyboard */}
    <path d="m54 139 432 0-27 13H81Z" fill="#3a4050" stroke="#8993a8" strokeOpacity=".48" strokeWidth="1.2"/>
    <path d="m81 152 378 0-9 6H90Z" fill="#202632" stroke="#080c13" strokeWidth="1"/>
    <path d="M64 141h410" stroke="var(--office-color)" opacity=".42" strokeWidth="1.2"/>
    <path d="m111 158-7 20m325-20 7 20" stroke="#697386" opacity=".48" strokeWidth="3"/>
    <path d="m196 145 105 0-7 10h-91Z" fill="#171c26" stroke="#808ba0" strokeOpacity=".5" strokeWidth="1"/>
    <path d="m203 148 88 0m-84 3 80 0m-69-6v7m12-7v7m12-7v7m12-7v7m12-7v7m12-7v7" stroke="#aab5ca" strokeOpacity=".28" strokeWidth=".8"/>

    {/* Foreground play floor */}
    <path d="M18 179h504" fill="none" stroke="#aab3d0" opacity=".12" strokeWidth="1"/>
    <path d="M30 179h480" fill="none" stroke="var(--office-color)" opacity=".18" strokeWidth="1.5"/>
    <path d="M0 210h540M0 240h540M0 270h540M270 184 20 270m250-86 110 86m-110-86 250 86m-250-86L160 270" fill="none" stroke="#b7bfda" opacity=".07" strokeWidth="1"/>
    </svg>
    <svg className="office-architecture office-architecture-mobile" viewBox="0 0 320 450" preserveAspectRatio="none" aria-hidden="true">
      <rect x="8" y="8" width="304" height="169" rx="9" fill="#111722" stroke="#aab5ce" strokeOpacity=".16"/>
      <path d="M17 17h286M17 17v8m286-8v8" fill="none" stroke="#c3cce0" opacity=".16" strokeWidth="1"/>

      <rect x="54" y="27" width="212" height="83" rx="5" fill="#080c13" stroke="#79869f" strokeOpacity=".48" strokeWidth="1.5"/>
      <rect x="59" y="32" width="202" height="73" rx="2" fill="#111a27"/>
      <path d="M62 34h196" stroke="#35c8ef" opacity=".48" strokeWidth="1.2"/>
      <path d="M68 43h42m-42 5h28m-28 8h55m-55 5h32m-32 8h48m-48 5h22m-22 8h39m-39 5h29m-29 5h42m65-47h29m-29 6h38m-38 7h25m-25 7h37m-37 7h22m-22 7h33m-33 7h18" fill="none" stroke="#8796b3" opacity=".34" strokeWidth="1.2"/>
      <path d="M68 43h13m32 18h10m-55 26h15m60-42h8m38 19h11" fill="none" stroke="#9a86ff" opacity=".82" strokeWidth="1.5"/>
      <path d="M149 110v10m22-10v10m-32 1h64" fill="none" stroke="#6e7789" opacity=".62" strokeWidth="3" strokeLinecap="round"/>

      <rect x="17" y="46" width="34" height="69" rx="4" fill="#090d14" stroke="#75819a" strokeOpacity=".45" strokeWidth="1.2"/>
      <rect x="21" y="50" width="26" height="61" rx="1" fill="#101a26"/>
      <path d="M25 59h15m-15 6h18m-18 7h12m-12 7h16m-16 7h11m-11 7h18m-18 7h13" stroke="#8fa2c0" strokeOpacity=".48" strokeWidth="1.1"/>
      <path d="M25 59h7m-7 20h8m-8 20h6" stroke="#52c8e9" strokeOpacity=".75" strokeWidth="1.4"/>
      <path d="M29 115v8m-7 1h23" stroke="#6e7789" strokeOpacity=".6" strokeWidth="2"/>

      <rect x="269" y="43" width="34" height="72" rx="4" fill="#090d14" stroke="#75819a" strokeOpacity=".45" strokeWidth="1.2"/>
      <rect x="273" y="47" width="26" height="64" rx="1" fill="#101a26"/>
      <path d="M277 56h18m-18 6h13m-13 7h17m-17 7h11" stroke="#91a2bc" strokeOpacity=".42" strokeWidth="1.1"/>
      <path d="M278 88v14m5-8v8m5-18v18m5-12v12" stroke="#35c8ef" strokeOpacity=".63" strokeWidth="1.8"/>
      <path d="M281 115v8m-7 1h23" stroke="#6e7789" strokeOpacity=".6" strokeWidth="2"/>

      <path d="m12 128 296 0-20 12H32Z" fill="#3a4050" stroke="#8993a8" strokeOpacity=".48" strokeWidth="1.2"/>
      <path d="m32 140 256 0-7 6H39Z" fill="#202632" stroke="#080c13" strokeWidth="1"/>
      <path d="M20 130h280" stroke="var(--office-color)" opacity=".42" strokeWidth="1.2"/>
      <path d="M58 146 53 171m209-25 5 25" stroke="#697386" opacity=".48" strokeWidth="3"/>
      <path d="m111 132 98 0-6 8h-86Z" fill="#171c26" stroke="#808ba0" strokeOpacity=".5" strokeWidth="1"/>
      <path d="m118 135 82 0m-78 3h74m-62-6v6m12-6v6m12-6v6m12-6v6m12-6v6m12-6v6" stroke="#aab5ca" strokeOpacity=".28" strokeWidth=".8"/>

      <path d="M8 177h304" fill="none" stroke="#aab3d0" opacity=".12" strokeWidth="1"/>
      <path d="M18 177h284" fill="none" stroke="var(--office-color)" opacity=".18" strokeWidth="1.5"/>
      <path d="M0 235h320M0 310h320M0 385h320M0 450h320M160 184 20 450m140-266 60 266m-60-266 140 266m-140-266L100 450" fill="none" stroke="#b7bfda" opacity=".065" strokeWidth="1"/>
    </svg>
  </>;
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
          x: .5 + .27 * Math.sin(motion / 1950), y: .84,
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
    <Architecture />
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

