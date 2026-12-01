import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { COVERS, getMap, MAPS, type CoverKind, type MapKind } from '../../game/data/maps';
import { mapPreview } from '../../game/world/generation/mapPreview';
import { seedFromText } from '../../store/gameBridge';
import { APP_VERSION } from '../../game/core/config';
import type { SaveMeta } from '../../game/save/CitySave';
import { useGameStore } from '../../store/gameStore';
import { deleteSave, exportSave, importSave, loadSave, refreshSaves } from '../../store/saveManager';
import { formatGameDate, formatMoney, formatNumber } from '../../utils/format';
import { Icon } from '../components/Icon';
import { MenuLogo } from './MenuLogo';
import { ChallengesTab } from './ChallengesTab';
import { StoriesTab } from './StoriesTab';

/** What the game is about (each is a real system in the game). */
const FEATURES: { icon: 'zone' | 'traffic' | 'money'; title: string; text: string }[] = [
  { icon: 'zone', title: 'Bölgele, büyüsün', text: 'Konut, ticaret, sanayi ve ofis bölgeleri talebe göre kendiliğinden gelişir.' },
  { icon: 'traffic', title: 'Akan trafik', text: 'Her yolculuk gerçek bir rota izler; park yeri, otobüs hattı ve kavşaklar önemlidir.' },
  { icon: 'money', title: 'Bütçeyi dengele', text: 'Vergiler, hizmetler, krediler: şehrin her kararı kasaya ve mutluluğa dokunur.' },
];

/** A map's top-down picture, drawn from the same terrain the game will build. */
export function MapThumb({ seed, map, cover, size, onStats }: { seed: number; map: MapKind; cover: CoverKind; size: number; onStats?: (s: { land: number; forest: number; water: number; flat: number }) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const res = size > 80 ? 72 : 40;
  const p = useMemo(() => mapPreview(seed, map, cover, res), [seed, map, cover, res]);
  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.putImageData(new ImageData(new Uint8ClampedArray(p.pixels), p.size, p.size), 0, 0);
    onStats?.(p);
  }, [p, onStats]);
  return <canvas ref={ref} width={p.size} height={p.size} className="map-thumb" style={{ width: size, height: size }} aria-hidden />;
}

const pct = (v: number) => `%${Math.round(v * 100)}`;

/** Ready-made maps: small previews to pick from, and the chosen one in detail with its land, woods and water shares. */
function MapPicker({ seed, map, cover, onPick }: { seed: number; map: MapKind; cover: CoverKind; onPick: (m: MapKind) => void }) {
  const [stats, setStats] = useState<{ land: number; forest: number; water: number; flat: number } | null>(null);
  const def = getMap(map);
  return (
    <div className="map-picker">
      <div className="map-grid" role="radiogroup" aria-label="Hazır haritalar">
        {MAPS.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={m.id === map} className={`map-card ${m.id === map ? 'active' : ''}`} onClick={() => onPick(m.id)} title={m.description} data-testid={`map-${m.id}`}>
            <MapThumb seed={seed} map={m.id} cover={cover} size={52} />
            <span>{m.name}</span>
          </button>
        ))}
      </div>
      <div className="map-detail" data-testid="map-detail">
        <MapThumb seed={seed} map={map} cover={cover} size={112} onStats={setStats} />
        <div>
          <strong>{def.name}</strong>
          <p>{def.description}</p>
          <div className="map-tags">
            {def.tags.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          {stats && (
            <div className="map-stats" data-testid="map-stats">
              Kara {pct(stats.land)} · Orman {pct(stats.forest)} · Su {pct(stats.water)} · Düz {pct(stats.flat)}
            </div>
          )}
          <small>256 × 256 kare · 2 km</small>
        </div>
      </div>
    </div>
  );
}

const randomSeed = () => String(Math.floor(Math.random() * 999_999_999));

const savedAgo = (t: number) =>
  new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function SaveRow({ m }: { m: SaveMeta }) {
  const [confirm, setConfirm] = useState(false);
  const { date } = formatGameDate(m.gameMinutes);
  return (
    <li className="save-row" data-testid="save-row">
      <button className="save-main" onClick={() => void loadSave(m.id)} data-testid={`load-${m.id}`} title="Bu kaydı aç">
        {m.thumbnail ? <img src={m.thumbnail} alt="" className="save-thumb" /> : <div className="save-thumb empty"><Icon name="building" size={20} /></div>}
        <div className="save-text">
          <div className="save-name">
            {m.name}
            {m.kind === 'auto' && <span className="chip">Otomatik</span>}
            {m.sandbox && <span className="chip">Yaratıcı</span>}
          </div>
          <div className="save-sub">
            {formatNumber(m.population)} nüfus · {m.sandbox ? 'sınırsız para' : formatMoney(m.balance)} · {date}
          </div>
          <div className="save-sub faint">
            {savedAgo(m.savedAt)} · {m.achievements} başarım · tohum {m.seed}
          </div>
        </div>
      </button>
      <div className="save-actions">
        <button className="icon-btn small" onClick={() => void exportSave(m.id)} title="Dosya olarak indir" data-testid={`export-${m.id}`}>
          <Icon name="download" size={14} />
        </button>
        {confirm ? (
          <button className="btn danger small" onClick={() => void deleteSave(m.id)} onBlur={() => setConfirm(false)} autoFocus data-testid={`confirm-delete-${m.id}`}>
            Sil?
          </button>
        ) : (
          <button className="icon-btn small" onClick={() => setConfirm(true)} title="Kaydı sil" data-testid={`delete-${m.id}`}>
            <Icon name="trash" size={14} />
          </button>
        )}
      </div>
    </li>
  );
}

function SavedCities() {
  const saves = useGameStore((s) => s.saves);
  const loaded = useGameStore((s) => s.savesLoaded);
  const persistent = useGameStore((s) => s.storagePersistent);
  const file = useRef<HTMLInputElement>(null);
  return (
    <div data-testid="saved-cities">
      {!persistent && <p className="hint warn-text">Bu tarayıcı kalıcı depolama sunmuyor: kayıtlar yalnızca sayfa açıkken durur. Dışa aktararak saklayın.</p>}
      {!loaded ? (
        <p className="hint">Kayıtlar okunuyor…</p>
      ) : saves.length === 0 ? (
        <p className="hint" data-testid="no-saves">Henüz kayıtlı şehir yok. Oyun içinde Ctrl+S ile veya Ayarlar → Oyun bölümünden kaydedebilirsiniz.</p>
      ) : (
        <ul className="save-list">
          {saves.map((m) => (
            <SaveRow key={m.id} m={m} />
          ))}
        </ul>
      )}
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="import-file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void importSave(f);
        }}
      />
      <button type="button" className="btn secondary full" onClick={() => file.current?.click()} data-testid="btn-import">
        <Icon name="upload" size={16} /> Dosyadan içe aktar
      </button>
    </div>
  );
}

export function MainMenu() {
  const set = useGameStore((s) => s.set);
  const saves = useGameStore((s) => s.saves);
  const [name, setName] = useState(useGameStore.getState().cityName);
  const [seed, setSeed] = useState(() => useGameStore.getState().seedText || randomSeed());
  const [tab, setTab] = useState<'new' | 'stories' | 'challenges' | 'saves'>('new');
  const [sandbox, setSandbox] = useState(useGameStore.getState().newSandbox);
  const [map, setMap] = useState<MapKind>(useGameStore.getState().newMap);
  const [cover, setCover] = useState<CoverKind>(useGameStore.getState().newCover);
  const seedNum = seedFromText(seed.trim() || '0');

  useEffect(() => {
    void refreshSaves();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cityName = name.trim() || 'Yeni Şehir';
    set({ cityName, seedText: seed.trim() || '0', newSandbox: sandbox, newMap: map, newCover: cover, newChallenge: null, newStory: null, newCareer: null, pendingLoad: null, currentSlot: null, screen: 'loading', loading: { fraction: 0, label: 'Hazırlanıyor' }, error: null });
  };
  const latest = saves[0];

  return (
    <div className="menu-screen menu-v2">
      <div className="menu-bg" aria-hidden>
        <div className="menu-haze" />
        <div className="menu-haze two" />
        <div className="menu-vignette" />
      </div>
      <section className="menu-hero" aria-label="Oyun hakkında">
        <h1 className="menu-logo-wrap">
          <MenuLogo className="menu-logo-svg" />
        </h1>
        <span className="menu-kicker">Şehir kurma simülasyonu</span>
        <p className="menu-lead">Boş bir vadiden yaşayan bir şehre. Yolları çiz, bölgeleri aç, insanları taşı; gerisini şehrin kendisi yapar.</p>
        <ul className="menu-features">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <span className="menu-feature-icon" aria-hidden>
                <Icon name={f.icon} size={16} />
              </span>
              <span>
                <strong>{f.title}</strong>
                <small>{f.text}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <div className="menu-card panel" data-testid="main-menu">
        <div className="menu-card-brand" aria-hidden>
          <MenuLogo className="menu-card-logo" />
        </div>
        <div className="menu-logo">
          <h2>{tab === 'new' ? 'Yeni şehir kur' : tab === 'stories' ? 'Hikâyeler ve kariyer' : tab === 'challenges' ? 'Meydan okumalar' : 'Kayıtlı şehirler'}</h2>
          <p>{tab === 'new' ? 'Adını ver, arazini seç, başla.' : tab === 'stories' ? 'Aşama aşama hedefler, yol ayrımları; muhtarlıktan büyükşehre.' : tab === 'challenges' ? 'Kurallar belli, süre kısa: yıldızları topla.' : 'Kaldığın yerden devam et ya da bir kayıt yükle.'}</p>
        </div>

        {latest && (
          <button className="btn primary full big continue" onClick={() => void loadSave(latest.id)} data-testid="btn-continue">
            <Icon name="play" size={16} /> Devam et: {latest.name}
          </button>
        )}

        <div className="tabs menu-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'new'} className={tab === 'new' ? 'active' : ''} onClick={() => setTab('new')} data-testid="menu-tab-new">
            Yeni şehir
          </button>
          <button role="tab" aria-selected={tab === 'stories'} className={tab === 'stories' ? 'active' : ''} onClick={() => setTab('stories')} data-testid="menu-tab-stories">
            Hikâye
          </button>
          <button role="tab" aria-selected={tab === 'challenges'} className={tab === 'challenges' ? 'active' : ''} onClick={() => setTab('challenges')} data-testid="menu-tab-challenges">
            Meydan okuma
          </button>
          <button role="tab" aria-selected={tab === 'saves'} className={tab === 'saves' ? 'active' : ''} onClick={() => setTab('saves')} data-testid="menu-tab-saves">
            Kayıtlı{saves.length ? ` (${saves.length})` : ''}
          </button>
        </div>

        {tab === 'new' ? (
          <form onSubmit={submit} className="new-city-form">
            <p className="setup-sentence" data-testid="setup-sentence">
              <input className="inline-input" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} placeholder="Yeni Şehir" aria-label="Şehir adı" data-testid="input-city" autoFocus size={Math.max(6, name.length)} /> şehrini{' '}
              <select className="inline-select" value={map} onChange={(e) => setMap(e.target.value as MapKind)} aria-label="Harita" data-testid="select-map">
                {MAPS.map((m) => (
                  <option key={m.id} value={m.id}>{m.name.toLocaleLowerCase('tr-TR')}</option>
                ))}
              </select>{' '}
              haritasında kuruyoruz,{' '}
              <select className="inline-select" value={cover} onChange={(e) => setCover(e.target.value as CoverKind)} aria-label="Başlangıç kaplaması" title={COVERS.find((c) => c.id === cover)?.description} data-testid="select-cover">
                {COVERS.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>{' '}
              ile başlıyoruz. Oyun:{' '}
              <select className="inline-select" value={sandbox ? 'creative' : 'free'} onChange={(e) => setSandbox(e.target.value === 'creative')} aria-label="Oyun modu" title={sandbox ? 'Sınırsız para, tüm binalar ve haritanın tamamı açık; başarım verilmez.' : 'Bütçe, kilitler ve başarımlarla normal oyun.'} data-testid="select-mode">
                <option value="free">serbest</option>
                <option value="creative">yaratıcı</option>
              </select>
              .
            </p>
            <MapPicker seed={seedNum} map={map} cover={cover} onPick={setMap} />
            <label className="field">
              <span>Harita tohumu</span>
              <div className="field-row">
                <input value={seed} maxLength={24} onChange={(e) => setSeed(e.target.value)} placeholder="Rastgele" data-testid="input-seed" />
                <button type="button" className="icon-btn" onClick={() => setSeed(randomSeed())} title="Rastgele tohum">
                  <Icon name="dice" size={18} />
                </button>
              </div>
              <small>Aynı tohum ve harita her zaman aynı araziyi üretir.</small>
            </label>
            <button type="submit" className={`btn full big ${latest ? 'secondary' : 'primary'}`} data-testid="btn-start">
              Şehri Kur
            </button>
          </form>
        ) : tab === 'stories' ? (
          <StoriesTab />
        ) : tab === 'challenges' ? (
          <ChallengesTab />
        ) : (
          <SavedCities />
        )}
        <div className="menu-foot">v{APP_VERSION}</div>
      </div>
    </div>
  );
}
