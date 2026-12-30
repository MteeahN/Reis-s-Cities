import type { AdviceLevel } from '../../game/systems/Advisors';
import { getGame } from '../../store/gameBridge';
import { useGameStore } from '../../store/gameStore';
import { Icon } from '../components/Icon';
import { PetitionSummary } from './PetitionCard';
import { tr } from '../../i18n';

const LEVEL: Record<AdviceLevel, string> = { high: tr('Acil'), medium: tr('Önemli'), low: tr('Öneri') };
const TOOL_LABEL: Record<string, string> = {
  power: tr('Elektrik'), water: tr('Su'), services: tr('Hizmetler'), zone: tr('Bölgeleme'), traffic: tr('Trafik'), select: tr('Seç'),
};

/** Advisors: what the city needs, from the simulation's own numbers, with the tool that fixes it. */
export function AdvisorsPanel() {
  const open = useGameStore((s) => s.popup === 'advisors');
  const advice = useGameStore((s) => s.advice);
  const set = useGameStore((s) => s.set);
  if (!open) return null;
  return (
    <div className="panel popover advisors-panel" data-testid="advisors-panel">
      <div className="panel-header">
        <h3>
          <Icon name="advisor" size={16} />{tr(' Danışmanlar')}
        </h3>
        <span className="muted small">{advice.length}{tr(' konu')}</span>
        <button className="icon-btn small" onClick={() => set({ popup: null })} title={tr('Kapat')}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <PetitionSummary />
      {advice.length === 0 ? (
        <p className="hint" data-testid="advisors-empty">{tr('Danışmanların şu an bir uyarısı yok: altyapı, hizmetler, iş, bütçe ve trafik yolunda.')}</p>
      ) : (
        <ul className="advice-list">
          {advice.map((a) => (
            <li key={a.id} className={`advice level-${a.level}`} data-testid="advice" data-id={a.id}>
              <div className="advice-head">
                <span className={`advice-level level-${a.level}`}>{LEVEL[a.level]}</span>
                <span className="advice-advisor">{a.advisor}</span>
              </div>
              <div className="advice-title">{a.title}</div>
              <p className="advice-text">{a.text}</p>
              <div className="advice-foot">
                <span className="muted small">{a.metric}</span>
                {a.tool && (
                  <button
                    className="feed-show"
                    onClick={() => {
                      getGame()?.setTool(a.tool!);
                      set({ popup: null });
                    }}
                    data-testid="advice-tool"
                  >
                    {TOOL_LABEL[a.tool] ? tr`${TOOL_LABEL[a.tool]} aracını aç` : tr('Aracı aç')}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
