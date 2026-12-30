import { getGame, stopGame } from '../../store/gameBridge';
import { saveBeforeLeaving } from '../../store/saveManager';
import { useGameStore } from '../../store/gameStore';
import { tr } from '../../i18n';

/** The council removed the mayor: keep building in creative mode, or go back to the menu. */
export function DismissedScreen() {
  const dismissed = useGameStore((s) => s.dismissed);
  const set = useGameStore((s) => s.set);
  if (!dismissed) return null;
  const toMenu = async () => {
    await saveBeforeLeaving();
    stopGame();
    set({ screen: 'menu', dismissed: false, settingsOpen: false, selection: null, hover: null, roadPlan: null, world: null, perf: null, minutes: 0 });
  };
  return (
    <div className="dismissed-screen" role="dialog" aria-modal="true" aria-labelledby="dismissed-title" data-testid="dismissed">
      <div className="dismissed-card panel">
        <h2 id="dismissed-title">{tr('Görevden alındınız')}</h2>
        <p>{tr("Halkın desteği bir ay boyunca %20'nin altında kaldı; meclis başkanlığa son verdi. Şehir sizi bekliyor, ama artık seçilmiş başkanı değilsiniz.")}</p>
        <div className="dismissed-actions">
          <button className="btn primary big" onClick={() => getGame()?.continueAsCreative()} data-testid="dismissed-creative">
            {tr('Yaratıcı modda devam et')}
          </button>
          <button className="btn secondary big" onClick={() => void toMenu()} data-testid="dismissed-menu">
            {tr('Ana menüye dön')}
          </button>
        </div>
        <p className="hint">{tr('Yaratıcı modda para sınırsızdır, görevden alınma yoktur; başarımlar kazanılmaz.')}</p>
      </div>
    </div>
  );
}
