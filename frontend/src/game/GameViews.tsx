import { useEffect, useState, type CSSProperties } from 'react';
import { boosts, formatTime, motionAt, seconds, type Clock, type Game, type Office, type Player, type Rank, type Send } from './state';
import { Mascot, OfficeBoard } from './OfficeBoard';
import { AVATARS, isAvatarId } from './identity';
import './game.css';
import './arcade.css';

export function Avatar({ player }: { player: Player }) {
  const identity = isAvatarId(player.avatar) ? AVATARS[player.avatar] : AVATARS.blue;
  return <span className="avatar" data-color={player.avatar} style={{ '--office-color': identity.color } as CSSProperties} aria-hidden="true">
    <img src={identity.image} alt="" />
  </span>;
}

export function OfficeCard({ office, game, clock, time, send }: {
  office: Office; game: Game; clock: Clock; time: number; send?: Send;
}) {
  const motion = motionAt(game, time);
  const effect = office.effect && office.effect.ends_at > motion ? office.effect : null;
  return <article className={'office' + (office.sabotage_until > motion ? ' under-invasion' : '')}
    style={{ '--office-color': office.color } as CSSProperties}>
    <header className="office-header">
      <Avatar player={office} />
      <div><strong>{office.nickname}</strong><small>{office.connected ? 'Connected' : 'Disconnected'}</small></div>
      <div className="office-score"><strong key={office.score} className="score-value">{office.score} pts</strong>
        <small>{office.bugs_fixed} fixed · {office.bugs.filter(bug => bug.expires_at > motion).length} active</small></div>
    </header>
    <OfficeBoard office={office} game={game} clock={clock} send={send} />
    <div className="office-flags">
      {office.sabotage_until > motion && <strong className="invasion">SABOTAGED</strong>}
      {effect && <strong>{boosts[effect.type].name} · {seconds(effect.ends_at, motion)}s
        {send && <> · {boosts[effect.type].message}</>}</strong>}
      {game.phase === 'QUESTION' && <span>IDE question {game.question?.number}</span>}
    </div>
  </article>;
}

export function Leaderboard({ rows, final = false }: { rows: Rank[]; final?: boolean }) {
  return <section className={'game-leaders' + (final ? ' final-leaders' : '')}>
    <h2>{final ? 'Final leaderboard' : 'Live leaderboard'}</h2>
    <ol>{rows.map(row => <li key={row.id} className={final && row.rank <= 3 ? 'podium' : undefined}
      style={{ '--office-color': row.color } as CSSProperties}>
      <span>#{row.rank}</span><Avatar player={row} /><strong>{row.nickname}</strong>
      <span>{row.score} pts</span><small>{row.bugs_fixed} fixed</small>
    </li>)}</ol>
  </section>;
}

export function useGameTime(clock: Clock) {
  const [time, setTime] = useState(clock.now);
  useEffect(() => {
    const timer = window.setInterval(() => setTime(clock.now()), 100);
    return () => window.clearInterval(timer);
  }, [clock]);
  return time;
}

function Countdown({ game, time }: { game: Game; time: number }) {
  const count = seconds(game.starts_at, time);
  return <div className="game-countdown" role="status">{count ? Math.min(5, count) : 'GO!'}</div>;
}

function QuestionOverlay({ question, time, send }: { question: Game['question']; time: number; send: Send }) {
  const [displayQuestion, setDisplayQuestion] = useState(question);
  const [closing, setClosing] = useState(false);
  const [selected, setSelected] = useState<{ id?: string; number: number; choice: number; changed: boolean } | null>(null);

  useEffect(() => {
    if (question) {
      setClosing(false);
      setDisplayQuestion(current => current && current.id === question.id && current.number === question.number &&
        current.answered === question.answered && current.selected_choice === question.selected_choice ? current : question);
      return;
    }
    if (!displayQuestion) return;
    setClosing(true);
    const timeout = window.setTimeout(() => {
      setDisplayQuestion(null);
      setClosing(false);
    }, 220);
    return () => window.clearTimeout(timeout);
  }, [question?.id, question?.number, question?.answered, question?.selected_choice, displayQuestion?.id, displayQuestion?.number]);

  useEffect(() => setSelected(null), [displayQuestion?.id, displayQuestion?.number]);

  if (!displayQuestion) return null;
  const current = question?.id === displayQuestion.id && question?.number === displayQuestion.number;
  const localSelection = selected && selected.id === displayQuestion.id && selected.number === displayQuestion.number
    ? selected : null;
  const selectedChoice = localSelection?.choice ?? displayQuestion.selected_choice;
  const locked = !current || time >= displayQuestion.ends_at;

  return <div className={'game-question-overlay' + (closing ? ' closing' : '')} role="dialog" aria-modal="true"
    aria-labelledby="question-prompt">
    <section className="game-question">
      <header className="question-heading">
        <div><p className="entry-kicker">JETBRAINS QUICK CHALLENGE</p><h2>Question {displayQuestion.number}</h2></div>
        <strong className="question-clock" role="timer">{seconds(displayQuestion.ends_at, time)}s</strong>
      </header>
      <h3 id="question-prompt">{displayQuestion.prompt}</h3>
      <div className="game-controls question-options">
        {displayQuestion.options?.map((option, choice) => {
          const isSelected = selectedChoice === choice;
          return <button type="button" key={option} data-choice={choice} aria-pressed={isSelected}
            className={isSelected ? 'selected' : ''}
            disabled={locked}
            onClick={() => {
              if (!displayQuestion.id) return;
              setSelected({ id: displayQuestion.id, number: displayQuestion.number, choice,
                changed: selectedChoice !== undefined && selectedChoice !== choice });
              send('question:answer', { questionId: displayQuestion.id, choice });
            }}>
            <b>{String.fromCharCode(65 + choice)}</b><span>{option}</span>
          </button>;
        })}
      </div>
      <p className="answer-locked" role="status" aria-live="polite">{locked
        ? 'Question expired - answer locked'
        : selectedChoice === undefined ? 'Choose an answer before time runs out'
          : localSelection?.changed ? 'Answer changed - you can still switch before time runs out'
            : 'Answer selected - you can still change it'}
      </p>
    </section>
  </div>;
}

function Podium({ rows }: { rows: Rank[] }) {
  const winners = [rows[1], rows[0], rows[2]];
  return <div className="podium-stage">{winners.map((row, i) => row ?
    <article key={row.id} className={'podium-place place-' + row.rank}
      style={{ '--office-color': row.color } as CSSProperties}>
      <Mascot className="victory" avatar={row.avatar} /><strong>#{row.rank} {row.nickname}</strong>
      <b>{row.score} XP</b>
    </article> : <div key={i} />)}</div>;
}

export function GameResults({ game, playerId }: { game: Game; playerId?: string }) {
  const row = game.leaderboard.find(player => player.id === playerId);
  const winner = game.leaderboard[0];
  if (game.phase === 'INTERRUPTED') return <>
    <h1>Round interrupted</h1><p>The organizer can reset the lobby for a new round.</p>
    {!playerId && !!game.leaderboard.length && <Leaderboard rows={game.leaderboard} />}
  </>;
  return <>
    <h1>{row ? 'Your results' : game.solo ? 'Solo round complete' : 'Round complete'}</h1>
    {row ? <div className="personal-results">
      <Avatar player={row} /><h2>{row.nickname}</h2>
      <p><strong>{row.score} points · Rank #{row.rank}</strong></p>
      <p>{row.bugs_fixed} bugs fixed · {row.correct_answers} correct JetBrains answers</p>
      <p>{row.boosts_used} boosts activated{!game.solo && <> · {row.sabotages_used} sabotages used</>}</p>
      {game.solo && game.personal_best != null && <p>Solo personal best · {game.personal_best} points</p>}
    </div> : <>
      {winner && (game.solo ? <div className="solo-victory"><Mascot className="victory" avatar={winner.avatar} />
        <h2>{winner.nickname} · {winner.score} XP</h2>
        <p>{winner.bugs_fixed} bugs fixed · {winner.correct_answers} correct JetBrains answers</p></div> :
        <><h2 className="winner">OFFICE CHAMPION! · {winner.nickname}</h2>
          <Podium rows={game.leaderboard} /></>)}
      {!game.solo && <Leaderboard rows={game.leaderboard} final />}
    </>}
  </>;
}

export function MobileGame({ game, playerId, clock, send }: {
  game: Game; playerId: string; clock: Clock; send: Send;
}) {
  const time = useGameTime(clock);
  const office = game.offices.find(item => item.id === playerId);
  if (game.phase === 'FINISHED' || game.phase === 'INTERRUPTED') return <GameResults game={game} playerId={playerId} />;
  if (!office) return <p>Reconnecting to your office…</p>;
  if (game.phase === 'COUNTDOWN') return <>
    <h1>Air Office Rush</h1><Countdown game={game} time={time} />
    <p>Catch the bugs before the clock runs out.</p>
  </>;
  const playing = (game.phase === 'PLAYING' || game.phase === 'FINAL_RUSH') && time < game.ends_at;
  const q = game.question;
  const rush = time >= (game.final_rush_at ?? Infinity);
  return <>
    <header className={'game-heading' + (game.ends_at - time <= 10_000 ? ' urgent' : '')}><h1 className={rush ? 'final-rush' : ''}>{rush ? 'FINAL RUSH' : 'Air Office Rush'}</h1>
      {time < game.starts_at + 750 && <strong className="go-signal" role="status">GO!</strong>}
      <strong>{formatTime(seconds(game.ends_at, time))}</strong></header>
    <QuestionOverlay question={q} time={time} send={send} />
    <OfficeCard office={office} game={game} time={time} clock={clock} send={playing ? send : undefined} />
    {playing && office.tokens > 0 && <section className="game-ability">
      <strong>Air Agent · {office.tokens}</strong>
      <div className="game-controls"><button disabled={!!office.effect} onClick={() => send('agent:activate')}>Send Junie</button></div>
    </section>}
    <Leaderboard rows={game.leaderboard} />
  </>;
}

export function DisplayGame({ game, clock }: { game: Game; clock: Clock }) {
  const time = useGameTime(clock);
  if (game.phase === 'FINISHED' || game.phase === 'INTERRUPTED') return <GameResults game={game} />;
  if (game.phase === 'COUNTDOWN') return <>
    <h1>JetBrains Air Office Rush</h1><Countdown game={game} time={time} />
    <p className="countdown-tip">Choose your Codee, hunt bugs, and answer quick IDE questions.</p>
  </>;
  const cols = game.offices.length <= 2 ? game.offices.length : game.offices.length <= 4 ? 2 : game.offices.length <= 9 ? 3 : 4;
  const rush = time >= (game.final_rush_at ?? Infinity);
  return <>
    <header className={'game-heading building-heading' + (game.ends_at - time <= 10_000 ? ' urgent' : '')}>
      <div><h1>JetBrains Air Office Rush</h1>
        <small>{game.leaderboard.filter(player => player.connected).length} active · {rush ? 'FINAL RUSH' : game.question ? 'IDE QUESTION' : 'BUG HUNT'}</small></div>
      <div className="broadcast-event" aria-live="polite">
        {time < game.starts_at + 750 ? 'GO!' : game.question ? <div className="display-question">
          <small>JETBRAINS IDE QUESTION {game.question.number} · {game.question.answered_count ?? 0} answered</small>
          <div>{game.question.prompt} <strong className="question-clock">{seconds(game.question.ends_at, time)}s</strong></div>
          <small className="display-options">{game.question.options?.map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`).join('   ')}</small>
        </div> : game.notice && game.notice.ends_at > motionAt(game, time) &&
          <>{game.notice.attacker} sent a Bug Invasion to {game.notice.target}!</>}
      </div>
      <strong>{formatTime(seconds(game.ends_at, time))}</strong>
    </header>
    <div className="office-grid" style={{ '--cols': cols } as CSSProperties}>
      {game.offices.map(office => <OfficeCard key={office.id} office={office} game={game} time={time} clock={clock} />)}
    </div>
    <Leaderboard rows={game.leaderboard} />
  </>;
}

export function AdminGame({ game, clock }: { game: Game; clock: Clock }) {
  const time = useGameTime(clock);
  if (game.phase === 'FINISHED' || game.phase === 'INTERRUPTED') return <GameResults game={game} />;
  return <section className="admin-game">
    <h2>{game.phase} · {game.phase === 'COUNTDOWN' ?
      seconds(game.starts_at, time) + 's to start' : formatTime(seconds(game.ends_at, time))}</h2>
    <p>Question {game.question_number ?? 0} / {game.question_starts?.length ?? 3}
      {game.question && <> · {game.question.answered_count ?? 0} answered this question · {seconds(game.question.ends_at, time)}s left</>}
      {game.answered_count != null && <> · {game.answered_count} answers submitted</>}
    </p>
    <ul>{game.offices.map(office => <li key={office.id}>
      {office.nickname} · {office.connected ? 'Connected' : 'Disconnected'}
      {office.sabotage_until > motionAt(game, time) && ' · SABOTAGED'}
    </li>)}</ul>
    <Leaderboard rows={game.leaderboard} />
  </section>;
}

