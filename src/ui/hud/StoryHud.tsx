import { useEffect, useState } from 'react';
import { METRIC_LABEL, metricValue, type GoalMetric } from '../../game/data/challenges';
import { getGame, stopGame } from '../../store/gameBridge';
import { saveBeforeLeaving } from '../../store/saveManager';
import { useGameStore } from '../../store/gameStore';
import { LOCALE, tr } from '../../i18n';

const DONE_KEY = 'reis.storiesDone';

/** Stories finished in this browser (id → 'easy' | 'hard'). */
export function storiesDone(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function markDone(id: string, hard: boolean): void {
  const all = storiesDone();
  if (all[id] === 'hard') return;
  all[id] = hard ? 'hard' : 'easy';
  localStorage.setItem(DONE_KEY, JSON.stringify(all));
}

/** The story's current stage: goal, progress, days left. */
export function StoryHud() {
  const s = useGameStore((st) => st.story);
  if (!s) return null;
  const c = s.current;
  const share = c ? Math.max(0, Math.min(1, s.value / Math.max(1, c.goal.target))) : 1;
  return (
    <section className="panel challenge-hud" data-testid="story-hud">
      <div className="challenge-head">
        <strong>{s.def.name}</strong>
        <span className="chip">
          {tr('Aşama ')}{s.stage} / {s.stages}
          {s.hard ? tr(' · Zor') : ''}
        </span>
      </div>
      {c ? (
        <>
          <div className="story-stage">{c.title}</div>
          <small className="challenge-rules">{c.text}</small>
          <div className="challenge-goal">
            {METRIC_LABEL[c.goal.metric]} {metricValue(c.goal.metric, s.value)} / {metricValue(c.goal.metric, c.goal.target)}
            <span className="challenge-days">{s.daysLeft}{tr(' gün kaldı')}</span>
          </div>
          <div className="progress small">
            <span style={{ width: `${Math.round(share * 100)}%` }} />
          </div>
          {c.reward > 0 && <small className="challenge-rules">{tr('Ödenek: ₺')}{c.reward.toLocaleString(LOCALE)}</small>}
        </>
      ) : (
        <small className="challenge-rules">{s.state === 'fork' ? tr('Yol ayrımı: seçiminizi bekliyor') : s.state === 'won' ? tr('Hikâye tamamlandı') : ''}</small>
      )}
    </section>
  );
}

/** Story dialogs: the introduction, the crossroads, and the end (won or lost). */
export function StoryDialog() {
  const s = useGameStore((st) => st.story);
  const set = useGameStore((st) => st.set);
  const [introSeen, setIntroSeen] = useState<string | null>(null);
  const [endSeen, setEndSeen] = useState(false);
  useEffect(() => {
    if (s?.state === 'won') markDone(s.def.id, s.hard);
  }, [s?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return null;
  const toMenu = async () => {
    await saveBeforeLeaving();
    stopGame();
    set({ screen: 'menu', story: null, settingsOpen: false, selection: null, hover: null, roadPlan: null, world: null, perf: null, minutes: 0 });
  };
  const card = (title: string, body: React.ReactNode, testId: string) => (
    <div className="dismissed-screen" role="dialog" aria-modal="true" data-testid={testId}>
      <div className="dismissed-card panel story-card">
        <h2>{title}</h2>
        {body}
      </div>
    </div>
  );
  if (s.state === 'playing' && s.stage === 1 && s.value === 0 && introSeen !== s.def.id) {
    return card(
      s.def.name,
      <>
        <p>{s.def.intro}</p>
        {s.current && (
          <p>
            <strong>{tr('İlk aşama: ')}{s.current.title}.</strong> {s.current.text} ({s.current.days}{tr(' gün)')}
          </p>
        )}
        <div className="dismissed-actions">
          <button
            className="btn primary big"
            onClick={() => {
              setIntroSeen(s.def.id);
              getGame()?.beginStory();
            }}
            data-testid="story-begin"
          >
            {tr('Başla')}
          </button>
        </div>
      </>,
      'story-intro',
    );
  }
  if (s.state === 'fork' && s.fork) {
    return card(
      tr('Yol ayrımı'),
      <>
        <p>{s.fork.prompt}</p>
        <div className="story-options">
          {s.fork.options.map((o, k) => (
            <button key={o.label} className="story-option" onClick={() => getGame()?.chooseStoryPath(k)} data-testid={`story-option-${k}`}>
              <strong>{o.label}</strong>
              <span>{o.text}</span>
              <small>
                {METRIC_LABEL[o.metric as GoalMetric]} {metricValue(o.metric as GoalMetric, o.target)} · {o.days}{tr(' gün · ödenek ₺')}{o.reward.toLocaleString(LOCALE)}
              </small>
            </button>
          ))}
        </div>
      </>,
      'story-fork',
    );
  }
  if ((s.state === 'won' || s.state === 'lost') && !endSeen) {
    return card(
      s.state === 'won' ? tr('Hikâye tamamlandı!') : tr('Süre doldu'),
      <>
        <p>{s.state === 'won' ? tr`${s.def.name} hikâyesini${s.hard ? tr(' zor seviyede') : ''} bitirdiniz.` : tr`${s.current?.title ?? tr('Aşama')} hedefine zamanında ulaşılamadı. Hikâye burada bitti.`}</p>
        <div className="dismissed-actions">
          <button
            className="btn primary big"
            onClick={() => {
              setEndSeen(true);
              getGame()?.resume();
            }}
            data-testid="story-continue"
          >
            {tr('Şehirle devam et')}
          </button>
          <button className="btn secondary big" onClick={() => void toMenu()} data-testid="story-menu">
            {tr('Ana menüye dön')}
          </button>
        </div>
      </>,
      'story-end',
    );
  }
  return null;
}
