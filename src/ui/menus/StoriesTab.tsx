import { useState } from 'react';
import { metricValue, ruleLines } from '../../game/data/challenges';
import { getMap, MAPS, type MapKind } from '../../game/data/maps';
import { CAREER_TITLES, HARD, isFork, STORIES, type StoryDef } from '../../game/data/stories';
import { ARCH_STYLE_DEFS, ARCH_STYLES, type ArchStyle } from '../../game/data/styles';
import { useGameStore } from '../../store/gameStore';
import { storiesDone } from '../hud/StoryHud';
import { MapThumb } from './MainMenu';

/** Stories (staged goals with a crossroads) and the career (titles that open styles). */
export function StoriesTab() {
  const set = useGameStore((s) => s.set);
  const done = storiesDone();
  const [hard, setHard] = useState(false);
  const [style, setStyle] = useState<ArchStyle>('ottoman');
  const [map, setMap] = useState<MapKind>('river');
  const [name, setName] = useState('Kariyer Şehri');

  const base = { pendingLoad: null, currentSlot: null, screen: 'loading' as const, loading: { fraction: 0, label: 'Hazırlanıyor' }, error: null, newSandbox: false, newChallenge: null };
  const startStory = (s: StoryDef) => set({ ...base, cityName: s.name, seedText: String(s.seed), newMap: s.map, newCover: s.cover, newStory: { def: s, hard }, newCareer: null });
  const startCareer = () => set({ ...base, cityName: name.trim() || 'Kariyer Şehri', seedText: String(Math.floor(Math.random() * 999_999_999)), newMap: map, newCover: 'natural', newStory: null, newCareer: { mainStyle: style } });

  return (
    <div className="challenges-tab" data-testid="stories-tab">
      <div className="story-level" role="group" aria-label="Zorluk">
        <button type="button" className={`style-btn ${!hard ? 'active' : ''}`} onClick={() => setHard(false)} data-testid="story-easy">
          Kolay
        </button>
        <button type="button" className={`style-btn ${hard ? 'active' : ''}`} onClick={() => setHard(true)} title={`Süreler %${Math.round(HARD.days * 100)}, ödenekler %${Math.round(HARD.reward * 100)}`} data-testid="story-hard">
          Zor
        </button>
      </div>
      <h3>Hikâyeler</h3>
      <ul className="challenge-list">
        {STORIES.map((s) => (
          <li key={s.id} className="challenge-card" data-testid={`story-${s.id}`}>
            <MapThumb seed={s.seed} map={s.map} cover={s.cover} size={56} />
            <div className="challenge-text">
              <div className="challenge-title">
                <strong>{s.name}</strong>
                {done[s.id] && <span className="story-done">✓ {done[s.id] === 'hard' ? 'Zor' : 'Kolay'}</span>}
              </div>
              <p>{s.intro}</p>
              <small>
                {getMap(s.map).name}
                {ruleLines(s.rules).map((r) => ` · ${r}`)}
              </small>
              <small className="challenge-goal-line">
                {s.steps.map((st) => (isFork(st) ? `Yol ayrımı (${st.options.map((o) => o.label).join(' / ')})` : `${st.title}: ${metricValue(st.goal.metric, st.goal.target)}`)).join(' → ')}
              </small>
            </div>
            <button type="button" className="btn small primary" onClick={() => startStory(s)} data-testid={`story-${s.id}-start`}>
              Başla
            </button>
          </li>
        ))}
      </ul>
      <h3>Kariyer</h3>
      <div className="custom-challenge" data-testid="career-setup">
        <small>
          Muhtarlıktan büyükşehir başkanlığına: {CAREER_TITLES.map((t) => `${t.name} (${t.min.toLocaleString('tr-TR')})`).join(' → ')}. Ana stilinizle başlarsınız; her terfide yeni stiller açılır.
        </small>
        <label>
          Şehir adı
          <input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Harita
          <select value={map} onChange={(e) => setMap(e.target.value as MapKind)}>
            {MAPS.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
        <label>
          Ana stil
          <select value={style} onChange={(e) => setStyle(e.target.value as ArchStyle)} data-testid="career-style">
            {ARCH_STYLES.map((id) => (
              <option key={id} value={id}>{ARCH_STYLE_DEFS[id].name}</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn full primary" onClick={startCareer} data-testid="career-start">
          Kariyere başla
        </button>
      </div>
    </div>
  );
}
