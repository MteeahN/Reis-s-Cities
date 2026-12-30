import { useState } from 'react';
import { CHALLENGES, dailyChallenge, goalLine, ruleLines, type ChallengeDef, type ChallengeRules, type GoalMetric } from '../../game/data/challenges';
import { getMap, MAPS, type MapKind } from '../../game/data/maps';
import { ZoneType } from '../../game/data/zones';
import { loadStars, starTotals } from '../../store/challengeStars';
import { useGameStore } from '../../store/gameStore';
import { MapThumb } from './MainMenu';
import { LOCALE, tr } from '../../i18n';

const TIERS: Record<GoalMetric, [number, number, number]> = {
  population: [250, 500, 900],
  jobs: [120, 280, 550],
  approval: [50, 62, 75],
  happiness: [60, 70, 80],
  balance: [25000, 50000, 100000],
};

const Stars = ({ n }: { n: number }) => (
  <span className="stars" aria-label={tr`${n} / 3 yıldız`}>
    {[0, 1, 2].map((k) => (
      <span key={k} className={k < n ? 'on' : ''}>★</span>
    ))}
  </span>
);

function Card({ c, best, onStart, testId }: { c: ChallengeDef; best: number; onStart: (c: ChallengeDef) => void; testId: string }) {
  return (
    <li className="challenge-card" data-testid={testId}>
      <MapThumb seed={c.seed} map={c.map} cover={c.cover} size={56} />
      <div className="challenge-text">
        <div className="challenge-title">
          <strong>{c.name}</strong>
          <Stars n={best} />
        </div>
        <p>{c.description}</p>
        <small>
          {getMap(c.map).name}
          {ruleLines(c.rules).map((r) => ` · ${r}`)}
        </small>
        <small className="challenge-goal-line">{goalLine(c.goal, c.days)}</small>
      </div>
      <button type="button" className="btn small primary" onClick={() => onStart(c)} data-testid={`${testId}-start`}>
        {tr('Başla')}
      </button>
    </li>
  );
}

/** Challenges: today's (the same for everyone), the ready-made crises, and a custom one put together from rules. */
export function ChallengesTab() {
  const set = useGameStore((s) => s.set);
  const stars = loadStars();
  const totals = starTotals(stars);
  const daily = dailyChallenge();
  const [map, setMap] = useState<MapKind>('river');
  const [budget, setBudget] = useState(70000);
  const [noLoans, setNoLoans] = useState(false);
  const [noIndustry, setNoIndustry] = useState(false);
  const [approval, setApproval] = useState(60);
  const [metric, setMetric] = useState<GoalMetric>('population');
  const [days, setDays] = useState(30);

  const start = (c: ChallengeDef) =>
    set({ cityName: c.name, seedText: String(c.seed), newSandbox: false, newMap: c.map, newCover: c.cover, newChallenge: c, newStory: null, newCareer: null, pendingLoad: null, currentSlot: null, screen: 'loading', loading: { fraction: 0, label: tr('Hazırlanıyor') }, error: null });

  const custom = (): ChallengeDef => {
    const rules: ChallengeRules = {};
    if (budget !== 70000) rules.budget = budget;
    if (noLoans) rules.noLoans = true;
    if (noIndustry) rules.banZones = [ZoneType.Industrial];
    if (approval !== 60) rules.approval = approval;
    return { id: 'custom', name: tr('Özel meydan okuma'), description: tr('Kendi kurallarınla.'), map, cover: 'natural', seed: Math.floor(Math.random() * 999_999_999), rules, goal: { metric, tiers: TIERS[metric] }, days };
  };

  return (
    <div className="challenges-tab" data-testid="challenges-tab">
      <div className="challenge-totals" data-testid="challenge-totals">
        ★ {totals.got} / {totals.max}{tr(' hazır meydan okumalarda')}{totals.daily ? tr` · günlüklerde ★ ${totals.daily}` : ''}
      </div>
      <h3>{tr('Günün meydan okuması')}</h3>
      <ul className="challenge-list">
        <Card c={daily} best={stars[daily.id] ?? 0} onStart={start} testId="challenge-daily" />
      </ul>
      <h3>{tr('Krizler')}</h3>
      <ul className="challenge-list">
        {CHALLENGES.map((c) => (
          <Card key={c.id} c={c} best={stars[c.id] ?? 0} onStart={start} testId={`challenge-${c.id}`} />
        ))}
      </ul>
      <h3>{tr('Özel')}</h3>
      <div className="custom-challenge">
        <label>
          {tr('Harita')}
          <select value={map} onChange={(e) => setMap(e.target.value as MapKind)}>
            {MAPS.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
        <label>
          {tr('Başlangıç parası')}
          <select value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
            {[70000, 45000, 25000, 15000].map((v) => (
              <option key={v} value={v}>₺{v.toLocaleString(LOCALE)}</option>
            ))}
          </select>
        </label>
        <label>
          {tr('Başlangıç onayı')}
          <select value={approval} onChange={(e) => setApproval(Number(e.target.value))}>
            {[60, 45, 35].map((v) => (
              <option key={v} value={v}>{tr`%${v}`}</option>
            ))}
          </select>
        </label>
        <label>
          {tr('Hedef')}
          <select value={metric} onChange={(e) => setMetric(e.target.value as GoalMetric)}>
            <option value="population">{tr('Nüfus')}</option>
            <option value="jobs">{tr('İş')}</option>
            <option value="approval">{tr('Onay')}</option>
            <option value="happiness">{tr('Mutluluk')}</option>
          </select>
        </label>
        <label>
          {tr('Süre')}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[15, 20, 30, 45].map((v) => (
              <option key={v} value={v}>{v}{tr(' gün')}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={noLoans} onChange={(e) => setNoLoans(e.target.checked)} />{tr(' Kredi yok')}
        </label>
        <label className="check">
          <input type="checkbox" checked={noIndustry} onChange={(e) => setNoIndustry(e.target.checked)} />{tr(' Sanayi yasak')}
        </label>
        <small>{goalLine({ metric, tiers: TIERS[metric] }, days)}</small>
        <button type="button" className="btn full primary" onClick={() => start(custom())} data-testid="challenge-custom-start">
          {tr('Özel meydan okumayı başlat')}
        </button>
      </div>
    </div>
  );
}
