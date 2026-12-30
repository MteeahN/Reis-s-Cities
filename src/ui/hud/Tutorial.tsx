import { useState } from 'react';
import type { ToolId } from '../../game/core/events';
import { getGame } from '../../store/gameBridge';
import { useGameStore } from '../../store/gameStore';
import { Icon } from '../components/Icon';
import { tr } from '../../i18n';

interface Step {
  mission: string;
  title: string;
  text: string;
  /** What "Göster" opens: a tool, and for zoning which zone. */
  show?: { tool: ToolId; zone?: number };
}

/**
 * "İlk adımlar": the first city's task list. Each step is ticked off by the
 * real city state (the matching mission's progress), never by a timer; a step
 * the player already knows can be put aside ("Biliyorum").
 */
export const FIRST_STEPS: readonly Step[] = [
  { mission: 'first_road', title: tr('Yol çizin'), text: tr('Yollar (Y) aracını seçip haritaya sürükleyerek bir cadde çizin. Şehir girişindeki otoyola bağlayın.'), show: { tool: 'road' } },
  { mission: 'first_zone', title: tr('Konut bölgesi açın'), text: tr('Bölgeleme (Z) → Konut. Yolun iki yanını boyayın; evler yalnızca yola bakan parsellerde gelişir.'), show: { tool: 'zone', zone: 1 } },
  { mission: 'first_power', title: tr('Elektrik verin'), text: tr('Elektrik (P) menüsünden bir santral kurun, sonra evlere kadar elektrik hattı çekin.'), show: { tool: 'power' } },
  { mission: 'first_water', title: tr('Su verin'), text: tr('Su (U) menüsünden bir su kulesi ya da kıyıya pompa kurun, sonra evlere kadar su borusu döşeyin.'), show: { tool: 'water' } },
  { mission: 'first_residents', title: tr('İlk sakinleri bekleyin'), text: tr('Konut talebi doluysa evler inşa edilir ve sakinler taşınır. Hızı 2× veya 3× yapabilirsiniz.') },
  { mission: 'mixed_city', title: tr('İş yerleri açın'), text: tr('Ticaret ve sanayi bölgeleri çizin. Sakinlerin çalışacak ve alışveriş yapacak yerlere ihtiyacı var.'), show: { tool: 'zone', zone: 2 } },
  { mission: 'pop_100', title: tr('100 kişiye ulaşın'), text: tr('Talebi izleyerek bölgeleri büyütün. Mutsuz haneler taşınır; panelde dertlerine bakın.') },
  { mission: 'sewage', title: tr('Atık suyu toplayın'), text: tr('Su menüsünden bir atık su tesisi kurun. Kanalizasyonu olmayan binalar 3. seviyeye çıkamaz.'), show: { tool: 'water' } },
  { mission: 'services', title: tr('Kamu hizmetlerini açın'), text: tr('Hizmetler menüsünden polis, itfaiye, sağlık ve okul kurun. Kapsama alanları sağlığı, suçu ve eğitimi belirler.'), show: { tool: 'services' } },
];

const SKIP_KEY = 'reis.firstSteps.skipped';

function loadSkipped(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SKIP_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function Tutorial() {
  const enabled = useGameStore((s) => s.settings.gameplay.tutorial);
  const achievements = useGameStore((s) => s.achievements);
  const [skipped, setSkipped] = useState(loadSkipped);
  const [open, setOpen] = useState(true);
  if (!enabled || achievements.length === 0) return null;
  const progress = (id: string) => {
    const a = achievements.find((x) => x.id === id);
    return !a ? 0 : a.earnedAt !== null ? 1 : a.progress;
  };
  const done = (s: Step) => progress(s.mission) >= 0.99 || skipped.includes(s.mission);
  const index = FIRST_STEPS.findIndex((s) => !done(s));
  if (index < 0) return null;
  const step = FIRST_STEPS[index];
  const finished = FIRST_STEPS.filter(done).length;
  const close = () => getGame()?.setGameplay({ tutorial: false });
  const skip = () => {
    const next = [...skipped, step.mission];
    setSkipped(next);
    localStorage.setItem(SKIP_KEY, JSON.stringify(next));
  };
  const show = () => {
    const g = getGame();
    if (!g || !step.show) return;
    g.setTool(step.show.tool);
    if (step.show.zone !== undefined) g.setZoneTool({ zone: step.show.zone });
  };
  return (
    <aside className={`panel tutorial ${open ? '' : 'collapsed'}`} data-testid="tutorial" aria-live="polite">
      <div className="tutorial-head">
        <button className="tutorial-toggle" onClick={() => setOpen(!open)} title={open ? tr('Küçült') : tr('Aç')} data-testid="tutorial-toggle-open">
          <span className="chip">
            {tr('İlk adımlar ')}{finished} / {FIRST_STEPS.length}
          </span>
          <span className="tutorial-dots" aria-hidden>
            {FIRST_STEPS.map((s, n) => (
              <i key={s.mission} className={done(s) ? 'done' : n === index ? 'current' : ''} />
            ))}
          </span>
        </button>
        <button className="icon-btn small" onClick={close} title={tr("İlk adımları kapat (Ayarlar'dan yeniden açılır)")} data-testid="tutorial-close">
          <Icon name="close" size={14} />
        </button>
      </div>
      {open && (
        <>
          <strong className="tutorial-title">{step.title}</strong>
          <p className="tutorial-text">{step.text}</p>
          {progress(step.mission) > 0 && progress(step.mission) < 0.99 && (
            <div className="progress small" title={tr('İlerleme')}>
              <span style={{ width: `${Math.round(progress(step.mission) * 100)}%` }} />
            </div>
          )}
          <div className="tutorial-actions">
            {step.show && (
              <button className="btn small primary" onClick={show} data-testid="tutorial-show">
                {tr('Göster')}
              </button>
            )}
            <button className="btn small" onClick={skip} title={tr('Bu adımı biliyorum; listeden çıkar')} data-testid="tutorial-skip">
              {tr('Biliyorum, geç')}
            </button>
          </div>
          <ol className="tutorial-steps">
            {FIRST_STEPS.map((s, n) => (
              <li key={s.mission} className={done(s) ? 'done' : n === index ? 'current' : ''}>
                {s.title}
              </li>
            ))}
          </ol>
        </>
      )}
    </aside>
  );
}
