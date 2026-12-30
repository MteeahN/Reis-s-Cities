import { memo } from 'react';
import { settlementOf } from '../../game/data/settlement';
import { STARTING_BUDGET, type GameSpeed } from '../../game/core/config';
import { getGame } from '../../store/gameBridge';
import { saveCity } from '../../store/saveManager';
import { useGameStore } from '../../store/gameStore';
import { formatGameDate, formatMoney, formatNumber } from '../../utils/format';
import { Icon, type IconName } from '../components/Icon';
import { LOCALE, tr } from '../../i18n';

function Stat({ icon, label, value, hint, tone }: { icon: IconName; label: string; value: string; hint: string; tone?: string }) {
  return (
    <div className="stat" title={hint}>
      <Icon name={icon} size={18} className={`stat-icon ${tone ?? ''}`} />
      <div className="stat-text">
        <span className="stat-label">{label}</span>
        <span className="stat-value">{value}</span>
      </div>
    </div>
  );
}

const PopulationStat = memo(function PopulationStat() {
  const pop = useGameStore((s) => s.population);
  const total = Math.round(pop?.total ?? 0);
  return (
    <div data-testid="population">
      <Stat
        icon="people"
        label={tr('Nüfus')}
        value={formatNumber(total)}
        hint={pop ? tr`Konut kapasitesi ${formatNumber(pop.housingCapacity)} · boş konut ${formatNumber(Math.round(pop.vacantHomes))}` : tr('Konut bölgeleri oluşturarak nüfus kazanın.')}
        tone="tone-green"
      />
    </div>
  );
});

const HappinessStat = memo(function HappinessStat() {
  const pop = useGameStore((s) => s.population);
  const has = !!pop && pop.total >= 1;
  const h = has ? Math.round(pop!.happiness) : 0;
  return (
    <Stat
      icon="smile"
      label={tr('Mutluluk')}
      value={has ? tr`%${h}` : '—'}
      hint={has ? tr('Ortalama vatandaş mutluluğu: arazi değeri, kirlilik, iş ve alışveriş imkânı.') : tr('Henüz vatandaş yok.')}
      tone={!has ? 'tone-yellow' : h >= 60 ? 'tone-green' : h >= 40 ? 'tone-yellow' : 'tone-red'}
    />
  );
});

/** The mayor's approval: value, where it heads, what makes it (in the tooltip). */
const ApprovalStat = memo(function ApprovalStat() {
  const a = useGameStore((s) => s.population?.approval);
  if (!a) return null;
  const v = Math.round(a.value);
  const trend = a.target > a.value + 1 ? '↑' : a.target < a.value - 1 ? '↓' : '';
  const lines = a.factors.map((f) => `${f.label}: ${f.value > 0 && f.label.indexOf(tr('Başlangıç')) < 0 ? '+' : ''}${Math.round(f.value)}`).join('\n');
  const warn = a.daysLeft !== null ? tr`\n\nDİKKAT: onay %20'nin altında; ${a.daysLeft} gün içinde görevden alınabilirsiniz.` : '';
  return (
    <div data-testid="approval">
      <Stat
        icon="heart"
        label={tr('Onay')}
        value={tr`%${v}${trend}`}
        hint={tr`Başkanın onay oranı, hedef %${Math.round(a.target)}:\n${lines}${warn}`}
        tone={v >= 50 ? 'tone-green' : v >= 30 ? 'tone-yellow' : 'tone-red'}
      />
    </div>
  );
});

const WeeklyStat = memo(function WeeklyStat() {
  const eco = useGameStore((s) => s.economy);
  const weekly = (eco?.projectedDaily ?? 0) * 7;
  return (
    <div data-testid="weekly">
      <Stat
        icon="trend"
        label={tr('Haftalık')}
        value={`${weekly >= 0 ? '+' : '−'}${formatMoney(Math.abs(weekly))}`}
        hint={tr('Tahmini haftalık net: vergi gelirleri − bakım giderleri − kredi ödemeleri. Ayrıntılar: Bütçe sekmesi.')}
        tone={weekly >= 0 ? 'tone-green' : 'tone-red'}
      />
    </div>
  );
});

const Budget = memo(function Budget() {
  const budget = useGameStore((s) => s.budget);
  if (!Number.isFinite(budget)) {
    return (
      <div data-testid="budget">
        <Stat icon="money" label={tr('Bütçe')} value={tr('Sınırsız')} hint={tr('Yaratıcı mod: para sınırsız, her bina, yol ve bölge açık, tüm arazi kullanılabilir. Gelir ve giderler yine Bütçe sekmesinde raporlanır.')} tone="tone-blue" />
      </div>
    );
  }
  return (
    <div data-testid="budget">
      <Stat
        icon="money"
        label={tr('Bütçe')}
        value={formatMoney(budget)}
        hint={tr`Belediye bütçesi. Başlangıç: ${formatMoney(STARTING_BUDGET)}. Vergiler eklenir; inşaat, bakım ve kredi ödemeleri düşülür.`}
        tone={budget < 0 ? 'tone-red' : budget < 5000 ? 'tone-yellow' : 'tone-blue'}
      />
    </div>
  );
});

const Clock = memo(function Clock() {
  const minutes = useGameStore((s) => s.minutes);
  const { date, time } = formatGameDate(minutes);
  return (
    <div className="clock" title={tr('Oyun içi tarih ve saat')}>
      <Icon name="clock" size={18} />
      <div className="stat-text">
        <span className="stat-label">{date}</span>
        <span className="stat-value mono">{time}</span>
      </div>
    </div>
  );
});

const SPEEDS: { speed: GameSpeed; icon: IconName; label: string; key: string }[] = [
  { speed: 1, icon: 'play', label: tr('Normal hız'), key: '1' },
  { speed: 2, icon: 'fast', label: tr('2x hız'), key: '2' },
  { speed: 3, icon: 'faster', label: tr('3x hız'), key: '3' },
];

const SpeedControls = memo(function SpeedControls() {
  const speed = useGameStore((s) => s.speed);
  const paused = useGameStore((s) => s.paused);
  return (
    <div className="speed-controls" role="group" aria-label={tr('Oyun hızı')}>
      <button
        className={`icon-btn ${paused ? 'active warn' : ''}`}
        onClick={() => getGame()?.togglePause()}
        title={tr('Duraklat / Devam (Space)')}
        aria-pressed={paused}
        data-testid="btn-pause"
      >
        <Icon name="pause" size={16} />
      </button>
      {SPEEDS.map((s) => (
        <button
          key={s.speed}
          className={`icon-btn ${!paused && speed === s.speed ? 'active' : ''}`}
          onClick={() => getGame()?.setSpeed(s.speed)}
          title={`${s.label} (${s.key})`}
          aria-pressed={!paused && speed === s.speed}
          data-testid={`btn-speed-${s.speed}`}
        >
          <Icon name={s.icon} size={16} />
        </button>
      ))}
    </div>
  );
});

/** Köy, belde, kasaba… by the real population. */
function Settlement() {
  const pop = useGameStore((s) => s.population?.total ?? 0);
  const t = settlementOf(pop);
  const career = useGameStore((s) => s.career);
  if (career)
    return (
      <span className="settlement" data-testid="settlement" title={career.next ? tr`${career.next.min.toLocaleString(LOCALE)} nüfusta ${career.next.name}` : tr('En yüksek unvan')}>
        {career.title}
      </span>
    );
  return (
    <span className="settlement" data-testid="settlement" title={t.next ? tr`${t.next.min.toLocaleString(LOCALE)} nüfusta ${t.next.name}` : tr('En büyük yerleşim')}>
      {t.name}
    </span>
  );
}

export function TopBar() {
  const cityName = useGameStore((s) => s.cityName);
  const level = useGameStore((s) => s.cityLevel);
  const set = useGameStore((s) => s.set);
  const helpOpen = useGameStore((s) => s.helpOpen);
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const popup = useGameStore((s) => s.popup);
  const walking = useGameStore((s) => s.walking);
  const saving = useGameStore((s) => s.saving);
  const earned = useGameStore((s) => s.achievements.filter((a) => a.earnedAt !== null).length);
  const unread = useGameStore((s) => s.feedUnread);
  const urgent = useGameStore((s) => s.advice.filter((a) => a.level === 'high').length);
  const togglePopup = (p: 'achievements' | 'stats' | 'feed' | 'advisors') => set({ popup: popup === p ? null : p, settingsOpen: false, helpOpen: false, ...(p === 'feed' ? { feedUnread: 0 } : {}) });

  return (
    <header className="topbar panel">
      <div className="brand">
        <div className="brand-mark" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <div className="brand-text">
          <span className="brand-title">REIS'S CITIES</span>
          <span className="brand-city" data-testid="city-name">{cityName}</span>
          <Settlement />
          <span className="brand-level" data-testid="city-level" title={level.next === null ? tr`En yüksek seviye · ${level.xp} XP` : tr`${level.xp} / ${level.next} XP — görevleri tamamlayarak seviye atlayın`}>
            {tr('Sv ')}{level.level}
            <span className="brand-xp"><span style={{ width: `${level.next === null ? 100 : ((level.xp - level.base) / (level.next - level.base)) * 100}%` }} /></span>
          </span>
        </div>
      </div>

      <div className="stats">
        <PopulationStat />
        <Budget />
        <WeeklyStat />
        <HappinessStat />
        <ApprovalStat />
      </div>

      <div className="topbar-right">
        <Clock />
        <SpeedControls />
        <div className="divider" />
        <button className={`icon-btn ${saving ? 'active' : ''}`} onClick={() => void saveCity('manual')} disabled={saving} title={tr('Kaydet (Ctrl+S)')} data-testid="btn-save">
          <Icon name="save" size={18} />
        </button>
        <button className={`icon-btn badge-btn ${popup === 'advisors' ? 'active' : ''}`} onClick={() => togglePopup('advisors')} title={tr('Danışmanlar — şehrin en çok neye ihtiyacı var')} data-testid="btn-advisors">
          <Icon name="advisor" size={18} />
          {urgent > 0 && <span className="count-badge alert" data-testid="advisors-urgent">{urgent}</span>}
        </button>
        <button className={`icon-btn badge-btn ${popup === 'feed' ? 'active' : ''}`} onClick={() => togglePopup('feed')} title={tr('Kent Sesi — vatandaşların istekleri ve şikâyetleri')} data-testid="btn-feed">
          <Icon name="chat" size={18} />
          {unread > 0 && <span className="count-badge alert" data-testid="feed-unread">{unread > 99 ? '99+' : unread}</span>}
        </button>
        <button className={`icon-btn ${walking ? 'active' : ''}`} onClick={() => getGame()?.toggleWalk()} title={tr('Şehirde yürü (I) — kameranın baktığı yerden birinci şahıs')} data-testid="btn-walk">
          <Icon name="walk" size={18} />
        </button>
        <button className="icon-btn" onClick={() => getGame()?.setPhotoMode(true)} title={tr('Fotoğraf modu — arayüzü gizle, ışık ve lens ayarla, fotoğraf çek')} data-testid="btn-photo">
          <Icon name="camera" size={18} />
        </button>
        <button className={`icon-btn ${popup === 'stats' ? 'active' : ''}`} onClick={() => togglePopup('stats')} title={tr('İstatistikler')} data-testid="btn-stats">
          <Icon name="chart" size={18} />
        </button>
        <button className={`icon-btn badge-btn ${popup === 'achievements' ? 'active' : ''}`} onClick={() => togglePopup('achievements')} title={tr('Görevler ve ödüller')} data-testid="btn-achievements">
          <Icon name="trophy" size={18} />
          {earned > 0 && <span className="count-badge">{earned}</span>}
        </button>
        <button
          className={`icon-btn ${settingsOpen ? 'active' : ''}`}
          onClick={() => set({ settingsOpen: !settingsOpen, helpOpen: false, popup: null })}
          title={tr('Ayarlar')}
          data-testid="btn-settings"
        >
          <Icon name="settings" size={18} />
        </button>
        <button
          className={`icon-btn ${helpOpen ? 'active' : ''}`}
          onClick={() => set({ helpOpen: !helpOpen, settingsOpen: false, popup: null })}
          title={tr('Kontroller (H)')}
          data-testid="btn-help"
        >
          <Icon name="help" size={18} />
        </button>
      </div>
    </header>
  );
}
