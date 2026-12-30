import { useEffect, useState } from 'react';
import { METRIC_LABEL, ruleLines } from '../../game/data/challenges';
import { recordStars } from '../../store/challengeStars';
import { getGame, stopGame } from '../../store/gameBridge';
import { saveBeforeLeaving } from '../../store/saveManager';
import { useGameStore } from '../../store/gameStore';
import { LOCALE, tr } from '../../i18n';

const Stars = ({ n }: { n: number }) => (
  <span className="stars" aria-label={tr`${n} yıldız`}>
    {[0, 1, 2].map((k) => (
      <span key={k} className={k < n ? 'on' : ''}>★</span>
    ))}
  </span>
);

const fmt = (metric: string, v: number) => (metric === 'approval' || metric === 'happiness' ? tr`%${v}` : v.toLocaleString(LOCALE));

/** The challenge being played: goal, progress to the next star, days left. */
export function ChallengeHud() {
  const c = useGameStore((s) => s.challenge);
  if (!c) return null;
  const g = c.def.goal;
  const next = g.tiers[Math.min(2, c.stars)];
  const prev = c.stars === 0 ? 0 : g.tiers[c.stars - 1];
  const share = c.stars >= 3 ? 1 : Math.max(0, Math.min(1, (c.value - prev) / Math.max(1, next - prev)));
  return (
    <section className="panel challenge-hud" data-testid="challenge-hud">
      <div className="challenge-head">
        <strong>{c.def.name}</strong>
        <Stars n={c.stars} />
      </div>
      <div className="challenge-goal">
        {METRIC_LABEL[g.metric]} {fmt(g.metric, c.value)}
        {c.stars < 3 && <span> / {fmt(g.metric, next)}</span>}
        <span className="challenge-days">{c.finished ? 'bitti' : tr`${c.daysLeft} gün kaldı`}</span>
      </div>
      <div className="progress small">
        <span style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
      {ruleLines(c.def.rules).length > 0 && <small className="challenge-rules">{ruleLines(c.def.rules).join(' · ')}</small>}
    </section>
  );
}

/** The result when a challenge ends: stars earned (kept as the best), go on freely or back to the menu. */
export function ChallengeResult() {
  const c = useGameStore((s) => s.challenge);
  const set = useGameStore((s) => s.set);
  const [seen, setSeen] = useState<string | null>(null);
  const [best, setBest] = useState(false);
  const key = c?.finished ? `${c.def.id}:${c.stars}` : null;
  useEffect(() => {
    if (c?.finished) setBest(recordStars(c.def.id, c.stars));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c?.finished || seen === key) return null;
  const toMenu = async () => {
    await saveBeforeLeaving();
    stopGame();
    set({ screen: 'menu', challenge: null, settingsOpen: false, selection: null, hover: null, roadPlan: null, world: null, perf: null, minutes: 0 });
  };
  const goOn = () => {
    setSeen(key);
    getGame()?.resume();
  };
  return (
    <div className="dismissed-screen" role="dialog" aria-modal="true" aria-labelledby="challenge-result-title" data-testid="challenge-result">
      <div className="dismissed-card panel challenge-result">
        <h2 id="challenge-result-title">{c.stars === 3 ? tr('Meydan okuma tamamlandı!') : c.stars > 0 ? tr('Süre doldu') : tr('Hedefe ulaşılamadı')}</h2>
        <div className="result-stars">
          <Stars n={c.stars} />
        </div>
        <p>
          {c.def.name}: {METRIC_LABEL[c.def.goal.metric].toLocaleLowerCase(LOCALE)} {fmt(c.def.goal.metric, c.value)}.{best && c.stars > 0 ? tr(' Yeni en iyi sonucunuz!') : ''}
        </p>
        <div className="dismissed-actions">
          <button className="btn primary big" onClick={goOn} data-testid="challenge-continue">
            {tr('Şehirle devam et')}
          </button>
          <button className="btn secondary big" onClick={() => void toMenu()} data-testid="challenge-menu">
            {tr('Ana menüye dön')}
          </button>
        </div>
      </div>
    </div>
  );
}
