import { useState } from 'react';
import { CROPS, FARMHOUSE_ID, PLOW_COST } from '../../game/data/farm';
import { styleOpensAt } from '../../game/data/stories';
import type { DecorToolState, DemolishFilter, PaintToolState, RoadMode, TerrainToolState, ToolId, TrafficToolMode, ZoneToolState } from '../../game/core/events';
import { getProp, PAINTS, PROP_GROUPS, PROPS, type PropGroup } from '../../game/data/decor';
import { BUS_DAILY_UPKEEP, BUS_PRICE, DEPOT_BUSES, STOP_COST as BUS_STOP_COST } from '../../game/simulation/Transit';
import { LIGHTS_COST, STOP_COST } from '../../game/tools/TrafficTool';
import { TERRAIN_BRUSH, TERRAIN_PRICE } from '../../game/tools/TerrainTool';
import { ZONES } from '../../game/data/zones';
import { ZONE_KINDS } from '../../game/data/buildings';
import { buildingsInGroup, growablePrice, storeysOf, ZONED_BUILDINGS, type BuildingDef } from '../../game/data/buildings';
import { ARCH_STYLE_DEFS, ARCH_STYLES, type ArchStyle } from '../../game/data/styles';
import { LINE_TYPES } from '../../game/data/infrastructure';
import { INFO_LAYERS } from '../../game/rendering/InfoLayers';
import { BUILDABLE_ROAD_TYPES as ROAD_TYPES, ROAD_CATEGORIES, ROAD_SURFACES, isRoadTypeUnlocked, type RoadCategory } from '../../game/data/roads';
import { getGame } from '../../store/gameBridge';
import { useGameStore } from '../../store/gameStore';
import { formatMoney, formatNumber } from '../../utils/format';
import { Icon, type IconName } from '../components/Icon';
import { FavStar, Thumb, useCatalog } from './catalog';
import { RoadSketch } from './RoadSketch';
import { BridgeSketch } from './BridgeSketch';
import { BRIDGE_STYLES, isBridgeStyleUnlocked } from '../../game/data/bridges';
import { LOCALE, tr } from '../../i18n';

interface ToolEntry {
  id: string;
  label: string;
  icon: IconName;
  tool?: ToolId;
  hotkey?: string;
  /** Development phase that delivers this tool, when not yet available. */
  phase?: number;
}

const TOOLS: ToolEntry[] = [
  { id: 'select', label: tr('Seç'), icon: 'cursor', tool: 'select', hotkey: 'V' },
  { id: 'road', label: tr('Yollar'), icon: 'road', tool: 'road', hotkey: 'Y' },
  { id: 'zone', label: tr('Bölgeleme'), icon: 'zone', tool: 'zone', hotkey: 'Z' },
  { id: 'building', label: tr('Binalar'), icon: 'building', tool: 'building', hotkey: 'B' },
  { id: 'power', label: tr('Elektrik'), icon: 'power', tool: 'power', hotkey: 'P' },
  { id: 'water', label: tr('Su'), icon: 'water', tool: 'water', hotkey: 'U' },
  { id: 'services', label: tr('Hizmetler'), icon: 'services', tool: 'services', hotkey: 'J' },
  { id: 'terrain', label: tr('Arazi'), icon: 'terrain', tool: 'terrain', hotkey: 'E' },
  { id: 'paint', label: tr('Kaplama'), icon: 'brush', tool: 'paint', hotkey: 'Q' },
  { id: 'field', label: tr('Çiftlik'), icon: 'tree', tool: 'field' },
  { id: 'decor', label: tr('Süsler'), icon: 'bench', tool: 'decor', hotkey: 'N' },
  { id: 'traffic', label: tr('Trafik'), icon: 'traffic', tool: 'traffic', hotkey: 'K' },
  { id: 'transit', label: tr('Otobüs'), icon: 'bus', tool: 'transit', hotkey: 'O' },
  { id: 'metro', label: 'Metro', icon: 'junction', tool: 'metro' },
  { id: 'move', label: tr('Taşı'), icon: 'move', tool: 'move', hotkey: 'M' },
  { id: 'demolish', label: tr('Yıkım'), icon: 'demolish', tool: 'demolish', hotkey: 'X' },
];

const MODES: { id: RoadMode; label: string; icon: IconName; hint: string }[] = [
  { id: 'straight', label: tr('Düz'), icon: 'road', hint: tr('Tıkla-tıkla veya sürükle-bırak ile düz yol') },
  { id: 'curve', label: tr('Kavisli'), icon: 'curve', hint: tr('Başlangıç → kontrol noktası → bitiş') },
  { id: 'free', label: tr('Serbest'), icon: 'freehand', hint: tr('Basılı tutup yolun gideceği yeri çizin; keskin dönüşler yumuşatılır') },
  { id: 'arc', label: tr('Yay'), icon: 'arc', hint: tr('Başlangıç → bitiş → yayın bükümü (dairesel yay)') },
  { id: 'upgrade', label: tr('Yenile'), icon: 'upgrade', hint: tr('Mevcut bir yolu seçili türe dönüştür; aynı türse seçili kaplamayla yeniden kapla') },
];

function RoadPicker() {
  const roadType = useGameStore((s) => s.roadType);
  const roadMode = useGameStore((s) => s.roadMode);
  const elevation = useGameStore((s) => s.roadElevation);
  const surface = useGameStore((s) => s.roadSurface);
  const bridge = useGameStore((s) => s.roadBridge);
  const population = useGameStore((s) => (s.sandbox ? Infinity : s.maxPopulation));
  const [cat, setCat] = useState<RoadCategory | 'bridge'>(() => ROAD_TYPES.find((t) => t.id === roadType)?.category ?? 'street');
  const roadName = ROAD_TYPES.find((t) => t.id === roadType)?.name ?? '';
  return (
    <div className="subtoolbar panel" data-testid="road-types">
      <div className="mode-group" role="tablist" aria-label={tr('Yol türleri')}>
        {ROAD_CATEGORIES.map((c) => (
          <button
            key={c.id}
            role="tab"
            aria-selected={cat === c.id}
            className={`mode-btn ${cat === c.id ? 'active' : ''}`}
            onClick={() => setCat(c.id)}
            data-testid={`road-cat-${c.id}`}
          >
            <span>{c.name}</span>
            <span className="count">{ROAD_TYPES.filter((t) => t.category === c.id).length}</span>
          </button>
        ))}
        <button
          role="tab"
          aria-selected={cat === 'bridge'}
          className={`mode-btn ${cat === 'bridge' ? 'active' : ''}`}
          onClick={() => setCat('bridge')}
          title={tr('Suyu geçen yollar seçili köprü modeliyle yapılır')}
          data-testid="road-cat-bridge"
        >
          <span>{tr('Köprüler')}</span>
          <span className="count">{BRIDGE_STYLES.length}</span>
        </button>
      </div>
      <div className="divider vertical" />
      <div className="mode-group" role="group" aria-label={tr('Çizim modu')}>
        {MODES.map((m) => (
          <button
            key={m.id}
            className={`mode-btn ${roadMode === m.id ? 'active' : ''}`}
            onClick={() => getGame()?.setRoadMode(m.id)}
            title={m.hint}
            data-testid={`road-mode-${m.id}`}
          >
            <Icon name={m.icon} size={16} />
            <span>{m.label}</span>
          </button>
        ))}
      </div>
      <div className="divider vertical" />
      <div className="mode-group surface-group" role="group" aria-label={tr('Kaplama')}>
        {ROAD_SURFACES.map((s) => (
          <button key={s.id} className={`mode-btn ${surface === s.id ? 'active' : ''}`} onClick={() => getGame()?.setRoadSurface(s.id)} title={tr`Yeni yollar ${s.name.toLowerCase()} kaplanır. Var olan yolu yeniden kaplamak için Yenile modunda aynı yol türüne tıklayın.`} data-testid={`road-surface-${s.id}`}>
            <span className={`surface-swatch sw-${s.id}`} aria-hidden />
            <span>{s.name}</span>
          </button>
        ))}
      </div>
      <div className="divider vertical" />
      <div className="mode-group elevation-group" role="group" aria-label={tr('Yol yüksekliği')} title={tr('Yolu yükseltin (PageUp / PageDown). Yükseltilmiş yollar ayaklar üzerinde durur, en az 6 m alçaktaki yolların üzerinden kavşak kurmadan geçer; köprü fiyatına yapılır, kenarlarına bina yapılmaz.')}>
        <button className="mode-btn" onClick={() => getGame()?.setRoadElevation(elevation + 3)} disabled={elevation >= 24} aria-label={tr('Yükselt')} data-testid="road-elev-up">
          <Icon name="chevronUp" size={16} />
        </button>
        <span className={`elev-value ${elevation > 0 ? 'raised' : ''}`} data-testid="road-elevation">
          <Icon name="elevated" size={14} /> {elevation === 0 ? tr('Zemin') : `+${elevation} m`}
        </span>
        <button className="mode-btn" onClick={() => getGame()?.setRoadElevation(elevation - 3)} disabled={elevation <= 0} aria-label={tr('Alçalt')} data-testid="road-elev-down">
          <Icon name="chevronDown" size={16} />
        </button>
      </div>
      <div className="divider vertical" />
      {cat === 'bridge' &&
        BRIDGE_STYLES.map((b) => {
          const unlocked = isBridgeStyleUnlocked(b, population);
          const active = b.id === bridge;
          return (
            <button
              key={b.id}
              className={`road-type road-card bridge-card ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}`}
              disabled={!unlocked}
              onClick={() => getGame()?.setRoadBridge(b.id)}
              data-testid={`bridge-style-${b.id}`}
              title={
                unlocked
                  ? tr`${b.description}
Su açıklığı ${b.minSpan > 0 ? `${b.minSpan}–` : tr('en fazla ')}${b.maxSpan} m${b.straight ? tr(' · düz geçer') : ''}
Suyu geçen yeni yollar (şu an: ${roadName}) bu köprüyle yapılır. Var olan köprüyü değiştirmek için Yenile modunda köprüye tıklayın.`
                  : tr`${formatNumber(b.unlockPopulation)} nüfusta açılır`
              }
            >
              <BridgeSketch style={b.id} />
              <span className="road-name">{b.name}</span>
              <span className="road-sub">{b.minSpan > 0 ? `${b.minSpan}–${b.maxSpan} m` : tr`${b.maxSpan} m'ye kadar`}</span>
              <span className="road-meta">
                {unlocked ? (
                  b.costFactor === 1 ? tr('köprü fiyatı') : tr`köprü ×${b.costFactor}`
                ) : (
                  <>
                    <Icon name="lock" size={11} /> {formatNumber(b.unlockPopulation)}
                  </>
                )}
              </span>
            </button>
          );
        })}
      {ROAD_TYPES.filter((t) => t.category === cat).map((t) => {
        const unlocked = isRoadTypeUnlocked(t, population);
        const active = t.id === roadType;
        return (
          <button
            key={t.id}
            className={`road-type road-card ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}`}
            disabled={!unlocked}
            onClick={() => getGame()?.setRoadType(t.id)}
            data-testid={`road-type-${t.id}`}
            title={
              unlocked
                ? tr`${t.description}\nGenişlik ${t.width} m · ${t.lanes} şerit · ${t.speedKmh} km/s · ${formatNumber(t.capacity)} araç/saat`
                : tr`${formatNumber(t.unlockPopulation)} nüfusta açılır`
            }
          >
            <RoadSketch t={t} />
            <span className="road-name">{t.name}</span>
            <span className="road-sub">
              {t.oneWay ? tr('tek yön') : tr('çift yön')} · {t.lanes}{tr(' şerit')}{t.median ? tr(' · refüj') : ''}
            </span>
            <span className="road-meta">
              {unlocked ? (
                `${formatMoney(t.costPerMeter)}/m`
              ) : (
                <>
                  <Icon name="lock" size={11} /> {formatNumber(t.unlockPopulation)}
                </>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const DEMOLISH_FILTERS: { id: DemolishFilter; name: string; hint: string; icon: IconName }[] = [
  { id: 'all', name: tr('Hepsi'), hint: tr('İmlecin altındaki her şey (hattın üzerinde: hat)'), icon: 'demolish' },
  { id: 'road', name: tr('Yollar'), hint: tr('Yalnızca yol parçaları'), icon: 'road' },
  { id: 'building', name: tr('Binalar'), hint: tr('Yalnızca binalar'), icon: 'building' },
  { id: 'prop', name: tr('Süsler'), hint: tr('Yalnızca süs eşyaları (bank, çardak…)'), icon: 'bench' },
  { id: 'tree', name: tr('Ağaçlar'), hint: tr('Yalnızca ağaçlar: tıklayın ya da basılı tutup sürükleyin, imlecin çevresindeki ağaçlar kesilir'), icon: 'tree' },
  { id: 'powerline', name: tr('Elektrik hatları'), hint: tr('Yalnızca elektrik hatları (yolun üzerindekiler dahil)'), icon: 'power' },
  { id: 'pipe', name: tr('Borular'), hint: tr('Yalnızca su boruları (su görünümü açılır)'), icon: 'water' },
];

function DemolishPicker() {
  const filter = useGameStore((s) => s.demolishFilter);
  return (
    <div className="subtoolbar panel" data-testid="demolish-picker">
      <div className="mode-group row" role="group" aria-label={tr('Yıkılacak')}>
        {DEMOLISH_FILTERS.map((f) => (
          <button key={f.id} className={`mode-btn ${filter === f.id ? 'active' : ''}`} onClick={() => getGame()?.setDemolishFilter(f.id)} title={f.hint} data-testid={`demolish-filter-${f.id}`}>
            <Icon name={f.icon} size={14} /> <span>{f.name}</span>
          </button>
        ))}
      </div>
      <span className="muted small">{tr('Tab: değiştir')}</span>
    </div>
  );
}

function LineName({ id, name }: { id: number; name: string }) {
  const [edit, setEdit] = useState<string | null>(null);
  if (edit === null)
    return (
      <span className="line-name" onDoubleClick={() => setEdit(name)} title={tr('Çift tıklayın: adını değiştir')}>
        {name}
      </span>
    );
  const done = () => {
    if (edit.trim()) getGame()?.renameBusLine(id, edit);
    setEdit(null);
  };
  return (
    <input
      className="line-name-input"
      value={edit}
      autoFocus
      maxLength={24}
      onChange={(e) => setEdit(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') done();
        if (e.key === 'Escape') setEdit(null);
      }}
      aria-label={tr('Hat adı')}
    />
  );
}

function TransitPicker() {
  const st = useGameStore((s) => s.transitTool);
  const t = useGameStore((s) => s.transit);
  return (
    <div className="subtoolbar panel transit-picker" data-testid="transit-picker">
      <div className="mode-group" role="group" aria-label={tr('Otobüs aracı')}>
        <button className={`mode-btn ${st.mode === 'stop' ? 'active' : ''}`} onClick={() => getGame()?.setTransitMode('stop')} title={tr`Yola tıklayın: durak (${formatMoney(BUS_STOP_COST)}); durağa tıklayın: kaldır`} data-testid="transit-mode-stop">
          {tr('Durak')}
        </button>
        <button className={`mode-btn ${st.mode === 'line' ? 'active' : ''}`} onClick={() => getGame()?.setTransitMode('line')} title={tr('Durakları sırayla seçin; ilk durağa ya da Enter: hattı aç')} data-testid="transit-mode-line">
          {tr('Hat çiz')}
        </button>
        <button className="mode-btn" onClick={() => getGame()?.placeBusDepot()} title={tr`Otobüs garajı kur: her garaj ${DEPOT_BUSES} otobüs barındırır`} data-testid="transit-depot">
          {tr('Garaj')}
        </button>
      </div>
      <div className="divider vertical" />
      <div className="transit-lines" data-testid="transit-lines">
        {t.lines.length === 0 ? (
          <span className="muted small">{tr('Henüz hat yok. Garaj kurun, durak koyun, sonra "Hat çiz" ile durakları sırayla seçin.')}</span>
        ) : (
          t.lines.map((l) => {
            const editing = st.mode === 'edit' && st.editLine === l.id;
            return (
              <div key={l.id} className={`transit-line ${editing ? 'editing' : ''}`} data-testid="transit-line">
                <button className="line-swatch" style={{ background: l.color }} onClick={() => getGame()?.cycleLineColor(l.id)} title={tr('Rengini değiştir')} aria-label={tr('Hat rengi')} />
                <LineName id={l.id} name={l.name} />
                <span className="muted small">
                  {l.stops}{tr(' durak · ')}{l.km.toFixed(1)}{tr(' km · ')}{Math.round(l.riders).toLocaleString(LOCALE)}/{l.capacity.toLocaleString(LOCALE)}{tr(' yolcu/gün')}
                  {l.transfers > 0 && tr` · ${l.transfers} hatla aktarma`}
                  {!l.ok && <span className="text-red">{tr(' · duraklar arasında yol yok')}</span>}
                  {l.ok && l.running < l.buses && <span className="text-red"> · {l.buses - l.running}{tr(' otobüs garajda yer yok')}</span>}
                </span>
                <button className={`mode-btn ${editing ? 'active' : ''}`} onClick={() => getGame()?.setTransitMode(editing ? 'line' : 'edit', l.id)} title={tr('Durak ekle / çıkar: duraklara tıklayın')} data-testid="transit-line-edit">
                  {tr('Düzenle')}
                </button>
                <button className="mode-btn" onClick={() => getGame()?.setLineBuses(l.id, l.buses - 1)} disabled={l.buses <= 0} title={tr('Otobüs sat (yarı fiyatı iade)')}>−</button>
                <span className="line-buses" title={tr('Otobüs sayısı')}>{l.buses} 🚌</span>
                <button className="mode-btn" onClick={() => getGame()?.setLineBuses(l.id, l.buses + 1)} title={tr`Otobüs al (${formatMoney(BUS_PRICE)}, günde ${formatMoney(BUS_DAILY_UPKEEP)} bakım)`} data-testid="transit-bus-add">+</button>
                <button className="icon-btn small" onClick={() => getGame()?.removeBusLine(l.id)} title={tr('Hattı kapat (otobüsler yarı fiyatına satılır)')}>
                  <Icon name="close" size={12} />
                </button>
              </div>
            );
          })
        )}
      </div>
      <div className="divider vertical" />
      <div className="transit-summary muted small">
        <div>{t.stops}{tr(' durak · ')}{Math.round(t.ridersPerDay).toLocaleString(LOCALE)}{tr(' yolcu/gün')}</div>
        <div className={t.depotCapacity === 0 || t.buses > t.depotCapacity ? 'text-red' : ''} data-testid="transit-depots">
          {t.depotCapacity === 0 ? tr('Garaj yok: otobüsler çalışmaz') : tr`Garaj: ${t.buses}/${t.depotCapacity} otobüs`}
        </div>
        <div>{tr('bilet ')}{formatMoney(Math.round(t.faresPerDay))}{tr('/gün · işletme ')}{formatMoney(Math.round(t.upkeepPerDay))}{tr('/gün')}</div>
        <div className="transit-hint">{st.hint ?? (st.mode === 'line' && st.draft.length ? tr`${st.draft.length} durak seçildi` : '')}</div>
      </div>
    </div>
  );
}

/** Metro: pick stations in order to dig a line; the lines with their riders; close a line. */
function MetroPicker() {
  const st = useGameStore((s) => s.metroTool);
  const m = useGameStore((s) => s.metro);
  return (
    <div className="subtoolbar panel" data-testid="metro-picker">
      <button
        className="mode-btn"
        onClick={() => {
          getGame()?.setTool('services');
          getGame()?.setBuildingType('metro_station');
        }}
        title={tr('Önce istasyonları kurun (₺6.000, 800 nüfusta açılır)')}
        data-testid="place-metro-station"
      >
        <Icon name="building" size={14} />{tr(' İstasyon kur')}
      </button>
      <div className="divider vertical" />
      <span className="small" data-testid="metro-plan">
        {st.picked.length === 0
          ? tr('İstasyonlara sırayla tıklayın')
          : tr`${st.picked.length} istasyon · ${(st.length / 1000).toFixed(2)} km tünel · ${formatMoney(st.cost)}`}
        {st.error ? <span className="text-red"> · {st.error}</span> : null}
      </span>
      <button className="mode-btn primary" disabled={st.picked.length < 2 || !!st.error} onClick={() => getGame()?.buildMetroLine()} title={tr('Hattı kur (Enter)')} data-testid="metro-build">
        {tr('Hattı kur')}
      </button>
      {st.picked.length > 0 && (
        <button className="mode-btn" onClick={() => getGame()?.clearMetroPick()} title={tr('Baştan (Esc) · son istasyonu geri al (Backspace)')}>
          {tr('Temizle')}
        </button>
      )}
      {m && m.lines.length > 0 && <div className="divider vertical" />}
      {m?.lines.map((l) => (
        <span key={l.id} className="metro-line-chip" style={{ borderColor: l.color }} title={tr`${l.km.toFixed(2)} km · ${l.active}/${l.stations} istasyon çalışıyor`}>
          <b style={{ color: l.color }}>{l.name}</b> {Math.round(l.riders).toLocaleString(LOCALE)}{tr(' yolcu/gün')}
          <button className="icon-btn small" onClick={() => getGame()?.removeMetroLine(l.id)} title={tr('Hattı kapat (tünel bedelinin yarısı geri)')} data-testid={`metro-remove-${l.id}`}>
            <Icon name="close" size={12} />
          </button>
        </span>
      ))}
      {m?.airport && <span className="muted small">{tr('· Havalimanı: günde ')}{m.airport.passengers.toLocaleString(LOCALE)}{tr(' yolcu')}</span>}
    </div>
  );
}

/** Fields: crops to sow (drag a rectangle), clearing, the farmhouse, and how the farms are doing. */
function FieldPicker() {
  const st = useGameStore((s) => s.fieldTool);
  const farms = useGameStore((s) => s.farms);
  const set = (patch: { crop: number }) => getGame()?.setFieldTool(patch);
  return (
    <div className="subtoolbar panel" data-testid="field-picker">
      <div className="mode-group row" role="group" aria-label={tr('Ürün')}>
        {CROPS.filter((c) => c.id > 0).map((c) => (
          <button key={c.id} className={`mode-btn ${st.crop === c.id ? 'active' : ''}`} onClick={() => set({ crop: c.id })} title={tr`${c.days} günde hasat · kare başı ~${c.yield} t · ton ₺${c.price}`} data-testid={`crop-${c.key}`}>
            <span className="surface-swatch" style={{ background: c.ripe }} aria-hidden />
            {c.name}
          </button>
        ))}
        <button className={`mode-btn ${st.crop === 0 ? 'active' : ''}`} onClick={() => set({ crop: 0 })} title={tr('Tarlayı kaldır (ücretsiz)')} data-testid="crop-erase">
          <Icon name="demolish" size={14} />{tr(' Kaldır')}
        </button>
      </div>
      <div className="divider vertical" />
      <button
        className="mode-btn"
        onClick={() => {
          getGame()?.setTool('services');
          getGame()?.setBuildingType(FARMHOUSE_ID);
        }}
        title={tr('Tarlaları ekip biçen çiftlik evi (12 kare içi, 96 kareye kadar)')}
        data-testid="place-farmhouse"
      >
        <Icon name="building" size={14} />{tr(' Çiftlik evi')}
      </button>
      <span className="muted small">
        {tr('Sürükleyip dikdörtgen çizin · düz, boş, bölgesiz arazi · kare ₺')}{PLOW_COST}
        {farms && farms.fields > 0 ? tr` · ${farms.fields} kare tarla, ${farms.tended} kare ekili-bakımlı · günde ₺${Math.round(farms.dailyIncome).toLocaleString(LOCALE)}` : ''}
      </span>
    </div>
  );
}

function PaintPicker() {
  const st = useGameStore((s) => s.paintTool);
  const set = (patch: Partial<PaintToolState>) => getGame()?.setPaintTool(patch);
  return (
    <div className="subtoolbar panel" data-testid="paint-picker">
      <div className="mode-group row" role="group" aria-label={tr('Kaplama')}>
        {PAINTS.map((p) => (
          <button key={p.id} className={`mode-btn ${st.paint === p.id ? 'active' : ''}`} onClick={() => set({ paint: p.id })} title={tr`₺${p.price}/m²`} data-testid={`paint-${p.key}`}>
            <span className="surface-swatch" style={{ background: p.swatch }} aria-hidden />
            {p.name}
          </button>
        ))}
        <button className={`mode-btn ${st.paint === 0 ? 'active' : ''}`} onClick={() => set({ paint: 0 })} title={tr('Kaplamayı sil (ücretsiz)')} data-testid="paint-erase">
          <Icon name="demolish" size={14} />{tr(' Sil')}
        </button>
      </div>
      <div className="divider vertical" />
      <div className="mode-group row" role="group" aria-label={tr('Fırça')}>
        {([2, 4, 8] as const).map((r) => (
          <button key={r} className={`mode-btn ${st.radius === r ? 'active' : ''}`} onClick={() => set({ radius: r })} title={tr('Fırça yarıçapı ( [ / ] )')}>
            {r} m
          </button>
        ))}
      </div>
      <span className="muted small">{tr('Basılı tutup boyayın · yalnızca şehre ait kuru arazi · görünüm içindir · Ctrl+Z geri alır')}</span>
    </div>
  );
}

function DecorPicker() {
  const st = useGameStore((s) => s.decorTool);
  const [group, setGroup] = useState<PropGroup>(() => getProp(st.defId).group);
  const set = (patch: Partial<DecorToolState>) => getGame()?.setDecorTool(patch);
  return (
    <div className="subtoolbar panel" data-testid="decor-picker">
      <div className="mode-group" role="tablist" aria-label={tr('Süs grupları')}>
        {PROP_GROUPS.map((g) => (
          <button key={g.id} role="tab" aria-selected={group === g.id} className={`mode-btn ${group === g.id ? 'active' : ''}`} onClick={() => setGroup(g.id)}>
            {g.name}
          </button>
        ))}
      </div>
      <div className="divider vertical" />
      {PROPS.filter((p) => p.group === group).map((p) => (
        <button key={p.id} className={`road-type road-card decor-card ${st.defId === p.id ? 'active' : ''}`} onClick={() => set({ defId: p.id })} data-testid={`decor-${p.id}`}>
          <span className="road-name">{p.name}</span>
          <span className="road-meta">{formatMoney(p.cost)}</span>
        </button>
      ))}
      <div className="divider vertical" />
      <div className="mode-group" role="group" aria-label={tr('Yerleştirme')}>
        {([['single', tr('Tek')], ['row', tr('Sıra')], ['scatter', tr('Serpme')]] as const).map(([m, label]) => (
          <button key={m} className={`mode-btn ${st.mode === m ? 'active' : ''}`} onClick={() => set({ mode: m })} title={m === 'single' ? tr('Tıklayarak tek tek') : m === 'row' ? tr('Sürükleyerek çizgi boyunca, aralıklı') : tr('Sürükleyerek çizilen dairenin içine serpiştir')} data-testid={`decor-mode-${m}`}>
            {label}
          </button>
        ))}
        {st.mode === 'row' && (
          <select value={st.spacing} onChange={(e) => set({ spacing: Number(e.target.value) })} title={tr('Aralık')} data-testid="decor-spacing">
            <option value={0}>{tr('Bitişik')}</option>
            {[2, 3, 4, 6, 8, 12].map((v) => (
              <option key={v} value={v}>{v} m</option>
            ))}
          </select>
        )}
        {st.mode === 'scatter' && (
          <select value={st.density} onChange={(e) => set({ density: Number(e.target.value) })} title={tr('Sıklık')} data-testid="decor-density">
            {[[1, tr('Seyrek')], [4, tr('Orta')], [10, tr('Sık')]].map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        )}
      </div>
      <div className="mode-group" role="group" aria-label={tr('Ayna')}>
        {([['none', tr('Ayna yok')], ['z', tr('Ayna ↔')], ['x', tr('Ayna ↕')]] as const).map(([m, label]) => (
          <button key={m} className={`mode-btn ${st.mirror === m ? 'active' : ''}`} onClick={() => set({ mirror: m })} title={m === 'none' ? tr('Yansıtma kapalı') : m === 'z' ? tr('Doğu–batı yansıt: her parçanın dikey çizginin öbür yanına simetriği konur') : tr('Kuzey–güney yansıt: her parçanın yatay çizginin öbür yanına simetriği konur')} data-testid={`decor-mirror-${m}`}>
            {label}
          </button>
        ))}
      </div>
      <span className="muted small decor-hint">
        {st.error ? <span className="text-red">{st.error}</span> : st.mode === 'single' ? tr('Tıklayın: yerleştir') : st.mode === 'row' ? tr('Sürükleyin: sıra') : tr('Sürükleyin: daire')}{tr(' · R: döndür (')}{st.rot}°){st.mirror !== 'none' ? tr(' · Shift+tık: ayna çizgisini taşı') : ''}
      </span>
    </div>
  );
}

const TERRAIN_OPS: { id: TerrainToolState['op']; name: string; hint: string }[] = [
  { id: 'raise', name: tr('Yükselt'), hint: tr('Basılı tutun: zemin yükselir') },
  { id: 'lower', name: tr('Alçalt'), hint: tr('Basılı tutun: zemin alçalır') },
  { id: 'flatten', name: tr('Düzle'), hint: tr('Basmaya başladığınız noktanın yüksekliğine düzler') },
  { id: 'smooth', name: tr('Yumuşat'), hint: tr('Engebeleri yumuşatır') },
  { id: 'pond', name: tr('Gölet'), hint: tr('Su seviyesinin altına kazar; çukur suyla dolar') },
  { id: 'canal', name: tr('Kanal'), hint: tr('Düz tabanlı, dik kenarlı su yolu kazar; sürükleyerek uzatın') },
  { id: 'beach', name: tr('Plaj'), hint: tr('Suya yumuşakça inen kıyı yapar (ortası suya yakın, kenarı yükselir)') },
  { id: 'hill', name: tr('Tepe'), hint: tr('Yuvarlak, yumuşak bir tepe yükseltir') },
  { id: 'mountain', name: tr('Dağ'), hint: tr('Sırtlı, engebeli bir zirve yükseltir') },
  { id: 'erode', name: tr('Erozyon'), hint: tr('Dik yamaçlardan toprağı aşağı akıtır: keskin kenarlar aşınır') },
];

function TerrainPicker() {
  const st = useGameStore((s) => s.terrainTool);
  const set = (patch: Partial<TerrainToolState>) => getGame()?.setTerrainTool(patch);
  return (
    <div className="subtoolbar panel" data-testid="terrain-picker">
      <div className="mode-group row" role="group" aria-label={tr('Arazi işlemi')}>
        {TERRAIN_OPS.map((o) => (
          <button key={o.id} className={`mode-btn ${st.op === o.id ? 'active' : ''}`} onClick={() => set({ op: o.id })} title={o.hint} data-testid={`terrain-op-${o.id}`}>
            {o.name}
          </button>
        ))}
      </div>
      <div className="divider vertical" />
      <div className="mode-group row" role="group" aria-label={tr('Fırça boyutu')}>
        {(['XS', 'S', 'M', 'L', 'XL'] as const).map((s) => (
          <button key={s} className={`mode-btn ${st.size === s ? 'active' : ''}`} onClick={() => set({ size: s })} title={tr`Fırça yarıçapı ${TERRAIN_BRUSH[s]} m ( [ / ] )`} data-testid={`terrain-size-${s}`}>
            {s} · {TERRAIN_BRUSH[s]} m
          </button>
        ))}
      </div>
      <div className="divider vertical" />
      <label className="terrain-strength" title={tr('Güç')}>
        {tr('Güç %')}{Math.round(st.strength * 100)}
        <input type="range" min={10} max={100} step={10} value={Math.round(st.strength * 100)} onChange={(e) => set({ strength: Number(e.target.value) / 100 })} data-testid="terrain-strength" />
      </label>
      <span className="muted small">{tr('Yol, bina ve satın alınmamış arazi değişmez · taşınan toprak ₺')}{TERRAIN_PRICE.toLocaleString(LOCALE)}{tr('/m³ · Ctrl+Z geri alır')}</span>
    </div>
  );
}

const TRAFFIC_MODES: { id: TrafficToolMode; name: string; hint: string; icon: IconName }[] = [
  { id: 'oneway', name: tr('Tek yön'), hint: tr('Bir yol parçasına tıklayın: tek yön → ters yön → çift yön'), icon: 'road' },
  { id: 'lights', name: tr('Trafik lambası'), hint: tr`Kavşağa sinyal kurun (${formatMoney(LIGHTS_COST)}). Yoğun kavşakları akıcı tutar; yayalar kırmızıda geçer.`, icon: 'traffic' },
  { id: 'stop', name: tr('Dur levhası'), hint: tr`Kavşağın tüm girişlerine dur levhası (${formatMoney(STOP_COST)}). Sakin kavşaklar için.`, icon: 'warning' },
  { id: 'roundabout', name: tr('Döner kavşak'), hint: tr('En az 3 yolun birleştiği kavşağa tıklayın: kavşak tek yönlü bir halkaya dönüşür, araçlar kesişmeden döner. Halka yol fiyatına yapılır.'), icon: 'roundabout' },
  { id: 'clear', name: tr('Kaldır'), hint: tr('Kavşak kontrolünü kaldırın'), icon: 'demolish' },
];

function TrafficPicker() {
  const st = useGameStore((s) => s.trafficTool);
  const t = st.target;
  return (
    <div className="subtoolbar panel" data-testid="traffic-picker">
      <div className="mode-group row" role="group" aria-label={tr('Trafik düzenleme')}>
        {TRAFFIC_MODES.map((m) => (
          <button key={m.id} className={`mode-btn ${st.mode === m.id ? 'active' : ''}`} onClick={() => getGame()?.setTrafficMode(m.id)} title={m.hint} data-testid={`traffic-mode-${m.id}`}>
            <Icon name={m.icon} size={14} /> <span>{m.name}</span>
          </button>
        ))}
      </div>
      <div className="traffic-target" data-testid="traffic-target">
        {t ? (
          <>
            <strong>{t.name}</strong> <span className="muted small">{t.detail}</span>
            <div className="small">
              {t.action}
              {t.cost > 0 ? ` · ${formatMoney(t.cost)}` : ''}
            </div>
          </>
        ) : (
          <span className="muted small">{TRAFFIC_MODES.find((m) => m.id === st.mode)!.hint}{tr(' · Tab: mod değiştir')}</span>
        )}
      </div>
    </div>
  );
}

const ZONE_HEX = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

function ZonePicker() {
  const zt = useGameStore((s) => s.zoneTool);
  const maxPop = useGameStore((s) => (s.sandbox ? Infinity : s.maxPopulation));
  const set = (patch: Partial<ZoneToolState>) => getGame()?.setZoneTool(patch);
  return (
    <div className="subtoolbar panel" data-testid="zone-picker">
      {ZONES.flatMap((z) => [
        { z, kind: 0, name: z.name, meta: z.description.split('.')[0], title: z.description, id: z.id },
        // Finer types of the zone (houses, row houses, apartments; shops, malls).
        ...ZONE_KINDS.flatMap((k, i) => (i > 0 && k.zone === z.type ? [{ z, kind: i, name: k.name, meta: k.description.split(':')[0], title: k.description, id: `${z.id}-${k.id}` }] : [])),
      ]).map(({ z, kind, name, meta, title, id }) => {
        const unlocked = maxPop >= z.unlockPopulation;
        return (
          <button
            key={id}
            className={`road-type zone-card ${zt.zone === z.type && (zt.kind ?? 0) === kind ? 'active' : ''} ${unlocked ? '' : 'locked'} ${kind ? 'zone-kind' : ''}`}
            disabled={!unlocked}
            onClick={() => set({ zone: z.type, kind })}
            title={unlocked ? title : tr`Kilitli — ${formatNumber(z.unlockPopulation)} nüfusta açılır`}
            data-testid={`zone-${id}`}
          >
            <span className="zone-swatch" style={{ background: ZONE_HEX(z.color) }} />
            <span className="road-name">{name}</span>
            <span className="road-meta">
              {unlocked ? meta : (<><Icon name="lock" size={11} /> {formatNumber(z.unlockPopulation)}{tr(' nüfus')}</>)}
            </span>
          </button>
        );
      })}
      <button className={`road-type zone-card ${zt.zone === 0 ? 'active' : ''}`} onClick={() => set({ zone: 0, kind: 0 })} data-testid="zone-erase" title={tr('Bölgeyi kaldır')}>
        <span className="zone-swatch erase" />
        <span className="road-name">{tr('Kaldır')}</span>
        <span className="road-meta">{tr('Bölgelemeyi sil')}</span>
      </button>
      <div className="divider vertical" />
      <div className="mode-group">
        <button className={`mode-btn ${zt.mode === 'fill' ? 'active' : ''}`} onClick={() => set({ mode: 'fill' })} data-testid="zone-mode-fill" title={tr('İmleci yolun yanındaki boş alana getirin: yolun o tarafı seçilir (yolun üzerinde iki taraf). Tıklayın veya sürükleyin.')}>
          <Icon name="road" size={14} /> <span>{tr('Yol kenarı')}</span>
        </button>
        <button className={`mode-btn ${zt.mode === 'brush' ? 'active' : ''}`} onClick={() => set({ mode: 'brush' })} data-testid="zone-mode-brush" title={tr('Sürükleyerek boya')}>
          <Icon name="zone" size={14} /> <span>{tr('Fırça')}</span>
        </button>
      </div>
      <div className="divider vertical" />
      <StylePicker />
      {zt.zone !== 0 && <DistrictRulesPicker />}
      <div className="stepper" title={zt.mode === 'fill' ? tr('Parsel derinliği (hücre)') : tr('Fırça boyutu')}>
        <span className="stepper-label">{zt.mode === 'fill' ? tr('Derinlik') : tr('Fırça')}</span>
        <div className="stepper-row">
          <button onClick={() => set(zt.mode === 'fill' ? { depth: Math.max(1, zt.depth - 1) } : { brush: Math.max(1, zt.brush - 1) })} aria-label={tr('Azalt')}>−</button>
          <strong data-testid="zone-size">{zt.mode === 'fill' ? tr`${zt.depth} hücre` : `${zt.brush * 2 - 1}×${zt.brush * 2 - 1}`}</strong>
          <button onClick={() => set(zt.mode === 'fill' ? { depth: Math.min(4, zt.depth + 1) } : { brush: Math.min(3, zt.brush + 1) })} aria-label={tr('Artır')}>+</button>
        </div>
      </div>
    </div>
  );
}

const WEALTH_OPTIONS = [
  { v: 0, name: tr('Karışık'), tip: tr('Her gelir düzeyinden evler') },
  { v: 1, name: tr('Mütevazı'), tip: tr('Sıra evler, lojmanlar, toplu konut: çok sakin, küçük daireler') },
  { v: 2, name: tr('Orta'), tip: tr('Apartmanlar, avlulu bloklar, kent evleri') },
  { v: 3, name: tr('Varlıklı'), tip: tr('Villalar, konaklar, rezidanslar: az sakin, arazi değerini yükseltir') },
] as const;
const HEIGHT_OPTIONS = [
  { v: 0, name: tr('Sınırsız'), tip: tr('Kuleler dahil her yükseklik') },
  { v: 1, name: tr('Alçak'), tip: tr('En çok 3 kat: binalar bu sınırı aşan seviyeye yükselemez') },
  { v: 2, name: tr('Orta'), tip: tr('En çok 7 kat') },
] as const;

/** What the zone asks of the buildings growing in it: who they are for and how tall they may get. */
function DistrictRulesPicker() {
  const zt = useGameStore((s) => s.zoneTool);
  const set = (patch: Partial<ZoneToolState>) => getGame()?.setZoneTool(patch);
  return (
    <div className="style-picker" data-testid="district-rules">
      {zt.zone === 1 && (
        <>
          <span className="stepper-label">{tr('Refah')}</span>
          <div className="style-row" role="group" aria-label={tr('Refah')}>
            {WEALTH_OPTIONS.map((o) => (
              <button key={o.v} className={`style-btn ${zt.wealth === o.v ? 'active' : ''}`} onClick={() => set({ wealth: o.v })} title={o.tip} data-testid={`wealth-${o.v}`}>
                {o.name}
              </button>
            ))}
          </div>
        </>
      )}
      <span className="stepper-label">{tr('Kat sınırı')}</span>
      <div className="style-row" role="group" aria-label={tr('Kat sınırı')}>
        {HEIGHT_OPTIONS.map((o) => (
          <button key={o.v} className={`style-btn ${zt.height === o.v ? 'active' : ''}`} onClick={() => set({ height: o.v })} title={o.tip} data-testid={`height-${o.v}`}>
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Architecture for zoning and hand-placed buildings (shared by both tools). */
function StylePicker() {
  const style = useGameStore((s) => s.zoneTool.style);
  const pick = (id: ArchStyle) => getGame()?.setZoneTool({ style: id });
  const career = useGameStore((s) => s.career);
  return (
    <div className="style-picker" role="group" aria-label={tr('Mimari stil')} data-testid="style-picker">
      <span className="stepper-label">{tr('Stil')}</span>
      <div className="style-row">
        {ARCH_STYLES.map((id) => {
          const d = ARCH_STYLE_DEFS[id];
          return (
            <button key={id} className={`style-btn ${style === id ? 'active' : ''} ${career && !career.styles.includes(id) ? 'locked' : ''}`} onClick={() => pick(id)} title={career && !career.styles.includes(id) ? tr`${d.name}: ${styleOpensAt(career.mainStyle, id).toLocaleString(LOCALE)} nüfusta açılır` : `${d.name}: ${d.description}`} data-testid={`style-${id}`}>
              <span className="style-swatch" aria-hidden>
                {d.swatch.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </span>
              <span>{d.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** What a card shows under the name: production, coverage or footprint. */
function buildingMeta(b: BuildingDef): string {
  if (b.utility?.power) return `${(b.utility.power / 1000).toFixed(1)} MW · ${formatMoney(b.cost)}`;
  if (b.utility?.water) return tr`${b.utility.water} m³ su · ${formatMoney(b.cost)}`;
  if (b.utility?.sewage) return tr`${b.utility.sewage} m³ atık · ${formatMoney(b.cost)}`;
  if (b.service) return `${b.service.radius * 8} m · ${formatMoney(b.cost)}`;
  return tr`${b.footprint[0]}×${b.footprint[1]} hücre · ${formatMoney(b.cost)}`;
}

const LINE_TOOL = { power: 'powerline', water: 'pipe' } as const;

/** Service buildings by purpose (the picker shows one tab at a time; search looks through all). */
const SERVICE_TABS: { id: string; name: string; ids: string[] }[] = [
  { id: 'safety', name: tr('Güvenlik'), ids: ['police_station', 'fire_station'] },
  { id: 'health', name: tr('Sağlık'), ids: ['clinic', 'hospital'] },
  { id: 'education', name: tr('Eğitim'), ids: ['kindergarten', 'school', 'high_school', 'university', 'library'] },
  { id: 'city', name: tr('Ulaşım ve otopark'), ids: ['metro_station', 'airport', 'parking_small', 'parking_lot', 'parking_garage', 'parking_underground', 'bus_depot'] },
  { id: 'garbage', name: tr('Çöp'), ids: ['garbage_depot', 'landfill', 'incinerator'] },
  { id: 'farm', name: tr('Çiftlik'), ids: ['farmhouse'] },
  { id: 'parks', name: tr('Parklar'), ids: ['park_small', 'park_large', 'formal_garden', 'carousel_park', 'playground', 'allotments', 'sports_field', 'swimming_pool'] },
];

function InfraPicker({ group, lineKind }: { group: 'power' | 'water' | 'service'; lineKind?: 'power' | 'pipe' }) {
  const buildingType = useGameStore((s) => s.buildingType);
  const tool = useGameStore((s) => s.tool);
  const maxPop = useGameStore((s) => (s.sandbox ? Infinity : s.maxPopulation));
  const lineTool = group === 'power' ? LINE_TOOL.power : group === 'water' ? LINE_TOOL.water : null;
  const buildingTool = group === 'service' ? 'services' : group;
  const all = buildingsInGroup(group);
  // Open on the tab of the building in hand.
  const [tab, setTab] = useState(() => SERVICE_TABS.find((t) => t.ids.includes(buildingType))?.id ?? 'safety');
  const inTab = (id: string) => {
    const t = SERVICE_TABS.find((x) => x.id === tab);
    // Anything not listed in a tab shows under the last one, so nothing is ever hidden.
    return t ? t.ids.includes(id) || (tab === 'parks' && !SERVICE_TABS.some((x) => x.ids.includes(id))) : true;
  };
  const catalog = useCatalog(all);
  const tabbed = group === 'service';
  const items = tabbed && !catalog.searching ? catalog.items.filter((b) => inTab(b.id)) : catalog.items;
  return (
    <div className={`subtoolbar panel infra-picker ${tabbed ? 'tabbed' : ''}`} data-testid={`picker-${group}`}>
      {tabbed && (
        <div className="mode-group row build-tabs" role="tablist" aria-label={tr('Hizmet türleri')}>
          {SERVICE_TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={`mode-btn ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)} data-testid={`service-tab-${t.id}`}>
              {t.name}
            </button>
          ))}
        </div>
      )}
      {catalog.controls}
      {tabbed && tab === 'city' && (
        <button
          className="road-type building-card line-card"
          onClick={() => getGame()?.startParkingLane()}
          title={tr('Yol aracını yenileme kipinde açar: tıkladığınız sokak otoparklı sokağa dönüşür (iki yanda park şeridi).')}
          data-testid="parking-lane-tool"
        >
          <span className="road-name">{tr('Sokağa park şeridi')}</span>
          <span className="road-meta">{tr('yolu otoparklı sokağa çevir')}</span>
        </button>
      )}
      {lineKind && lineTool && (
        <button
          className={`road-type building-card line-card ${tool === lineTool ? 'active' : ''}`}
          onClick={() => getGame()?.setTool(lineTool)}
          title={LINE_TYPES[lineKind].description}
          data-testid={`line-tool-${lineKind}`}
        >
          <span className="road-name">{LINE_TYPES[lineKind].name}</span>
          <span className="road-meta">{formatMoney(LINE_TYPES[lineKind].costPerMeter)}{tr('/m · çizerek')}</span>
        </button>
      )}
      {catalog.empty}
      {items.map((b) => {
        const locked = maxPop < b.unlockPopulation;
        return (
          <button
            key={b.id}
            className={`road-type building-card ${tool === buildingTool && b.id === buildingType ? 'active' : ''} ${locked ? 'locked' : ''}`}
            disabled={locked}
            onClick={() => {
              if (tool !== buildingTool) getGame()?.setTool(buildingTool);
              getGame()?.setBuildingType(b.id);
            }}
            title={locked ? tr`${formatNumber(b.unlockPopulation)} nüfusta açılır` : b.description}
            data-testid={`building-type-${b.id}`}
          >
            <Thumb id={b.id} />
            <span className="road-name">{b.name}</span>
            <FavStar id={b.id} />
            <span className="road-meta">
              {locked ? (
                <>
                  <Icon name="lock" size={11} /> {formatNumber(b.unlockPopulation)}{tr(' nüfus')}
                </>
              ) : (
                buildingMeta(b)
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function LayersPopover() {
  const open = useGameStore((s) => s.layersOpen);
  const layer = useGameStore((s) => s.infoLayer);
  if (!open) return null;
  return (
    <div className="subtoolbar panel layers" data-testid="layers">
      <button className={`layer-btn ${layer === null ? 'active' : ''}`} onClick={() => getGame()?.setInfoLayer(null)}>
        {tr('Kapalı')}
      </button>
      {INFO_LAYERS.map((l) => (
        <button
          key={l.id}
          className={`layer-btn ${layer === l.id ? 'active' : ''}`}
          onClick={() => getGame()?.setInfoLayer(l.id)}
          data-testid={`layer-${l.id}`}
        >
          {l.name}
        </button>
      ))}
    </div>
  );
}

const BUILD_TABS = [
  { id: 'landmark', name: tr('Simgeler'), zone: 0 },
  { id: 'res', name: tr('Konut'), zone: 1 },
  { id: 'com', name: tr('Ticaret'), zone: 2 },
  { id: 'ind', name: tr('Sanayi'), zone: 3 },
  { id: 'off', name: tr('Ofis'), zone: 4 },
] as const;

type HeightBand = 'all' | 'low' | 'mid' | 'high';

const HEIGHT_BANDS: { id: HeightBand; name: string; hint: string }[] = [
  { id: 'all', name: tr('Hepsi'), hint: tr('Tüm binalar') },
  { id: 'low', name: tr('Alçak'), hint: tr('1–2 kat') },
  { id: 'mid', name: tr('Az katlı'), hint: tr('3–5 kat') },
  { id: 'high', name: tr('Yüksek'), hint: tr('6 kat ve üzeri') },
];

function inBand(b: BuildingDef, band: HeightBand): boolean {
  if (band === 'all') return true;
  const s = storeysOf(b);
  return band === 'low' ? s <= 2 : band === 'mid' ? s >= 3 && s <= 5 : s >= 6;
}

function BuildingPicker() {
  const buildingType = useGameStore((s) => s.buildingType);
  const maxPop = useGameStore((s) => (s.sandbox ? Infinity : s.maxPopulation));
  const current = ZONED_BUILDINGS.find((b) => b.id === buildingType);
  const [tab, setTab] = useState<(typeof BUILD_TABS)[number]['id']>(current ? BUILD_TABS.find((t) => t.zone === current.zone)!.id : 'landmark');
  const zone = BUILD_TABS.find((t) => t.id === tab)!.zone;
  const style = useGameStore((s) => s.zoneTool.style);
  const [height, setHeight] = useState<HeightBand>('all');
  const zoneList = ZONED_BUILDINGS.filter((b) => b.zone === zone);
  const catalog = useCatalog(zone === 0 ? buildingsInGroup('landmark') : zoneList.filter((b) => inBand(b, height)));
  const choose = (id: (typeof BUILD_TABS)[number]['id']) => {
    setTab(id);
    const z = BUILD_TABS.find((t) => t.id === id)!.zone;
    const first = z ? ZONED_BUILDINGS.find((b) => b.zone === z) : buildingsInGroup('landmark')[0];
    if (first) getGame()?.setBuildingType(first.id);
  };
  return (
    <div className="subtoolbar panel building-picker" data-testid="building-types">
      <div className="tabs build-tabs" role="tablist">
        {BUILD_TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => choose(t.id)} data-testid={`build-tab-${t.id}`}>
            {t.name}
          </button>
        ))}
      </div>
      {zone !== 0 && (
        <div className="mode-group height-bands" role="group" aria-label={tr('Kat sayısı')}>
          {HEIGHT_BANDS.map((h) => (
            <button
              key={h.id}
              className={`mode-btn ${height === h.id ? 'active' : ''}`}
              onClick={() => setHeight(h.id)}
              title={h.hint}
              data-testid={`height-band-${h.id}`}
            >
              <span>{zone === 1 && h.id === 'low' ? tr('Evler') : h.name}</span>
              <span className="count">{zoneList.filter((b) => inBand(b, h.id)).length}</span>
            </button>
          ))}
        </div>
      )}
      {catalog.controls}
      {catalog.empty}
      {zone === 0 ? (
        <LandmarkCards buildingType={buildingType} items={catalog.items} />
      ) : (
        <>
          <div className="growable-cards">
            {catalog.items.map((b) => {
              const locked = maxPop < (ZONES.find((z) => z.type === zone)?.unlockPopulation ?? 0);
              const people = b.residents ? tr`${b.residents} kişi` : tr`${b.workers} iş`;
              return (
                <button
                  key={b.id}
                  className={`road-type building-card ${b.id === buildingType ? 'active' : ''} ${locked ? 'locked' : ''}`}
                  disabled={locked}
                  onClick={() => getGame()?.setBuildingType(b.id)}
                  title={tr`${b.name} — ${b.level}. seviye, ${people}. Elle yerleştirilir, bölgesi kendiliğinden atanır.`}
                  data-testid={`building-type-${b.id}`}
                >
                  <Thumb id={b.id} style={style} />
                  <span className="road-name">{b.name}</span>
                  <FavStar id={b.id} />
                  <span className="road-meta">
                    {tr('Sv ')}{b.level} · {b.footprint[0]}×{b.footprint[1]} · {people} · {formatMoney(growablePrice(b))}
                  </span>
                </button>
              );
            })}
          </div>
          <StylePicker />
        </>
      )}
    </div>
  );
}

function LandmarkCards({ buildingType, items }: { buildingType: string; items: BuildingDef[] }) {
  return (
    <>
      {items.map((b) => (
        <button
          key={b.id}
          className={`road-type building-card ${b.id === buildingType ? 'active' : ''}`}
          onClick={() => getGame()?.setBuildingType(b.id)}
          title={b.description}
          data-testid={`building-type-${b.id}`}
        >
          <Thumb id={b.id} />
          <span className="road-name">{b.name}</span>
          <FavStar id={b.id} />
          <span className="road-meta">
            {b.footprint[0]}×{b.footprint[1]}{tr(' hücre · ')}{formatMoney(b.cost)}
          </span>
          {b.unique && <span className="badge">{tr('Tek')}</span>}
        </button>
      ))}
      <div className="subtoolbar-note">{tr('Konut, ticaret ve sanayi binaları bölgelemeyle (Z) kendiliğinden gelişir ya da yandaki sekmelerden tek tek yerleştirilir.')}</div>
    </>
  );
}

function LayersButton() {
  const open = useGameStore((s) => s.layersOpen);
  const layer = useGameStore((s) => s.infoLayer);
  const set = useGameStore((s) => s.set);
  return (
    <button
      className={`tool ${open || layer ? 'active' : ''}`}
      onClick={() => set({ layersOpen: !open })}
      title={tr('Bilgi katmanları (L)')}
      data-testid="tool-layers"
    >
      <Icon name="layers" size={22} />
      <span className="tool-label">{tr('Katmanlar')}</span>
      <kbd>L</kbd>
    </button>
  );
}

export function Toolbar() {
  const tool = useGameStore((s) => s.tool);
  const grid = useGameStore((s) => s.grid);
  const undoState = useGameStore((s) => s.undoState);

  return (
    <div className="toolbar-wrap">
      {tool === 'road' && <RoadPicker />}
      {tool === 'building' && <BuildingPicker />}
      {tool === 'zone' && <ZonePicker />}
      {tool === 'demolish' && <DemolishPicker />}
      {tool === 'traffic' && <TrafficPicker />}
      {tool === 'terrain' && <TerrainPicker />}
      {tool === 'paint' && <PaintPicker />}
      {tool === 'field' && <FieldPicker />}
      {tool === 'metro' && <MetroPicker />}
      {tool === 'transit' && <TransitPicker />}
      {tool === 'decor' && <DecorPicker />}
      {(tool === 'power' || tool === 'powerline') && <InfraPicker group="power" lineKind="power" />}
      {(tool === 'water' || tool === 'pipe') && <InfraPicker group="water" lineKind="pipe" />}
      {tool === 'services' && <InfraPicker group="service" />}
      <LayersPopover />
      <nav className="toolbar panel" aria-label={tr('İnşaat araçları')}>
        {TOOLS.map((t) => {
          const available = t.tool !== undefined;
          const active = available && (tool === t.tool || (t.tool === 'power' && tool === 'powerline') || (t.tool === 'water' && tool === 'pipe'));
          return (
            <button
              key={t.id}
              className={`tool ${active ? 'active' : ''} ${available ? '' : 'locked'} ${t.id === 'demolish' ? 'danger' : ''}`}
              disabled={!available}
              onClick={() => t.tool && getGame()?.setTool(t.tool)}
              title={available ? (t.hotkey ? `${t.label} (${t.hotkey})` : t.label) : tr`${t.label} — Aşama ${t.phase} ile gelecek`}
              data-testid={`tool-${t.id}`}
            >
              <Icon name={t.icon} size={22} />
              <span className="tool-label">{t.label}</span>
              {available ? (t.hotkey ? <kbd>{t.hotkey}</kbd> : null) : <span className="tool-lock"><Icon name="lock" size={10} /></span>}
            </button>
          );
        })}
        <div className="divider vertical" />
        <button
          className="tool"
          disabled={!undoState.undo}
          onClick={() => getGame()?.undo()}
          title={undoState.undo ? tr`Geri al: ${undoState.undo} (Ctrl+Z)` : tr('Geri alınacak bina işlemi yok')}
          data-testid="tool-undo"
        >
          <Icon name="undo" size={22} />
          <span className="tool-label">{tr('Geri al')}</span>
          <kbd>⌃Z</kbd>
        </button>
        <button
          className="tool"
          disabled={!undoState.redo}
          onClick={() => getGame()?.redo()}
          title={undoState.redo ? tr`Yinele: ${undoState.redo} (Ctrl+Y)` : tr('Yinelenecek işlem yok')}
          data-testid="tool-redo"
        >
          <Icon name="redo" size={22} />
          <span className="tool-label">{tr('Yinele')}</span>
          <kbd>⌃Y</kbd>
        </button>
        <div className="divider vertical" />
        <button
          className={`tool ${grid ? 'active' : ''}`}
          onClick={() => getGame()?.toggleGrid()}
          title={tr('Izgarayı göster/gizle (G)')}
          data-testid="tool-grid"
        >
          <Icon name="grid" size={22} />
          <span className="tool-label">{tr('Izgara')}</span>
          <kbd>G</kbd>
        </button>
        <LayersButton />
        <button className="tool" onClick={() => getGame()?.centerCamera()} title={tr('Şehir merkezine dön (C / Home)')} data-testid="tool-home">
          <Icon name="home" size={22} />
          <span className="tool-label">{tr('Merkez')}</span>
          <kbd>C</kbd>
        </button>
      </nav>
    </div>
  );
}
