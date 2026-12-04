import { ARCH_STYLE_DEFS } from '../../game/data/styles';
import type { BuildingInfo, FieldInfo, RoadInfo, ShapeOption } from '../../game/core/events';
import { getBuilding, growablePrice } from '../../game/data/buildings';
import { getRoadType } from '../../game/data/roads';
import { getBridgeStyle } from '../../game/data/bridges';
import { LINE_TYPES } from '../../game/data/infrastructure';
import { getZone, ZoneType, type ZoneKind } from '../../game/data/zones';
import { TERRAIN_TYPE_LABEL, type CellInfo } from '../../game/world/WorldGrid';
import { getGame } from '../../store/gameBridge';
import { useGameStore } from '../../store/gameStore';
import { formatMeters, formatMoney, formatNumber } from '../../utils/format';
import { Icon } from '../components/Icon';

/** Hand-shaping a growable: storeys, look, lot and wings, each with its price. */
function ShapeSection({ b, shape }: { b: BuildingInfo; shape: NonNullable<BuildingInfo['shape']> }) {
  const unit = b.residents > 0 ? 'kişi' : 'iş';
  const tip = (o: ShapeOption) => o.error ?? `${formatNumber(o.capacity)} ${unit}${o.price > 0 ? `, ${formatMoney(o.price)}` : ', ücretsiz'}`;
  const Step = ({ o, label, change, testId }: { o: ShapeOption; label: string; change: Parameters<NonNullable<ReturnType<typeof getGame>>['reshapeBuilding']>[1]; testId: string }) => (
    <button className="btn small shape-step" disabled={!!o.error} title={tip(o)} onClick={() => getGame()?.reshapeBuilding(b.id, change)} data-testid={testId}>
      {label}
    </button>
  );
  const o = shape.options;
  const [w, d] = shape.size;
  return (
    <div className="shape-section" data-testid="shape-section">
      <div className="section-title">Biçim</div>
      <div className="shape-row">
        <span>Kat</span>
        <Step o={o.floorsDown} label="−" change={{ floors: shape.floors - 1 }} testId="shape-floors-down" />
        <b data-testid="shape-floors">{shape.floors}</b>
        <Step o={o.floorsUp} label="+" change={{ floors: shape.floors + 1 }} testId="shape-floors-up" />
      </div>
      <div className="shape-row">
        <span>Görünüş</span>
        <button className="btn small shape-step" title="Ücretsiz" onClick={() => getGame()?.reshapeBuilding(b.id, { variant: (shape.variant + shape.variants - 1) % shape.variants })} data-testid="shape-variant-prev">‹</button>
        <b data-testid="shape-variant">{shape.variant + 1} / {shape.variants}</b>
        <button className="btn small shape-step" title="Ücretsiz" onClick={() => getGame()?.reshapeBuilding(b.id, { variant: (shape.variant + 1) % shape.variants })} data-testid="shape-variant-next">›</button>
      </div>
      <div className="shape-row">
        <span>Cephe</span>
        <Step o={o.narrower} label="−" change={{ size: [w - 1, d] }} testId="shape-narrower" />
        <b>{w} kare</b>
        <Step o={o.wider} label="+" change={{ size: [w + 1, d] }} testId="shape-wider" />
      </div>
      <div className="shape-row">
        <span>Derinlik</span>
        <Step o={o.shallower} label="−" change={{ size: [w, d - 1] }} testId="shape-shallower" />
        <b>{d} kare</b>
        <Step o={o.deeper} label="+" change={{ size: [w, d + 1] }} testId="shape-deeper" />
      </div>
      <div className="shape-row">
        <span>Kanat</span>
        {(['L', 'T', 'U'] as const).map((k) => (
          <button key={k} className={`btn small shape-step ${shape.wings === k ? 'active' : ''}`} disabled={shape.wings !== k && !!o[`wings${k}`].error} title={tip(o[`wings${k}`])} onClick={() => getGame()?.reshapeBuilding(b.id, { wings: shape.wings === k ? undefined : k })} data-testid={`shape-wings-${k}`}>
            {k}
          </button>
        ))}
      </div>
      <p className="hint">Büyütmenin bedeli eklenen yerle orantılı; görünüş ücretsiz. Kütlesi elle değişen bina kendiliğinden büyümez.</p>
    </div>
  );
}

function KV({ k, v, cls, testId }: { k: string; v: React.ReactNode; cls?: string; testId?: string }) {
  return (
    <div className="kv">
      <span>{k}</span>
      <strong className={cls} data-testid={testId}>{v}</strong>
    </div>
  );
}

function Errors({ valid, errors, okText }: { valid: boolean; errors: string[]; okText: string }) {
  return valid ? (
    <div className="notice ok">{okText}</div>
  ) : (
    <ul className="notice bad" data-testid="plan-errors">
      {errors.map((e) => <li key={e}>{e}</li>)}
    </ul>
  );
}

function CellDetails({ cell, zone, landValue, pollution, field }: { cell: CellInfo; zone: number; landValue: number; pollution: number; field?: FieldInfo }) {
  return (
    <>
      {field && (
        <>
          <KV k="Tarla" v={field.crop} testId="field-crop" />
          <KV k="Büyüme" v={`%${Math.round(field.growth * 100)}`} />
          <KV k="Toprak verimi" v={`%${Math.round(field.fertility * 100)}`} cls={field.fertility >= 0.9 ? 'text-green' : field.fertility < 0.6 ? 'text-yellow' : undefined} />
          <KV k="Bakım" v={field.care > 0 ? `%${Math.round(field.care * 100)}` : 'Yakında çiftlik evi yok'} cls={field.care > 0 ? undefined : 'text-red'} />
          {field.daysLeft !== null && <KV k="Hasada" v={`${field.daysLeft.toFixed(1)} gün`} />}
        </>
      )}
      <KV k="Bölge" v={zone ? getZone(zone as ZoneKind).name : 'Yok'} />
      <KV k="Arazi değeri" v={landValue} testId="cell-land-value" />
      {pollution > 0 && <KV k="Kirlilik" v={pollution} cls="text-yellow" />}
      <KV k="Hücre" v={`${cell.i}, ${cell.j}`} cls="mono" />
      <KV k="Chunk" v={`${cell.chunkX}, ${cell.chunkZ}`} cls="mono" />
      <KV k="Arazi tipi" v={TERRAIN_TYPE_LABEL[cell.type]} />
      <KV k="Yükseklik" v={`${cell.height.toFixed(1)} m`} />
      <KV k="Eğim" v={`%${(cell.slope * 100).toFixed(0)}`} />
      <KV k="Mülkiyet" v={cell.unlocked ? 'Şehre ait' : 'Satın alınmamış'} cls={cell.unlocked ? 'text-green' : 'text-yellow'} />
      <KV
        k="İnşaat"
        v={!cell.unlocked ? 'Arazi kilitli' : cell.buildable ? 'Uygun' : 'Uygun değil'}
        cls={cell.buildable && cell.unlocked ? 'text-green' : 'text-red'}
      />
    </>
  );
}

function RoadDetails({ road }: { road: RoadInfo }) {
  const endLabel = (d: number) => (d === 1 ? 'çıkmaz' : d === 2 ? 'bağlantı' : `${d} yollu kavşak`);
  return (
    <>
      <KV k="Uzunluk" v={formatMeters(road.length)} />
      <KV k="Genişlik / Şerit" v={`${road.width} m · ${road.lanes}${road.oneWay ? ' (tek yön)' : ''}`} />
      <KV k="Hız sınırı" v={`${road.speedKmh} km/s`} />
      <KV k="Kapasite" v={`${formatNumber(road.capacity)} araç/saat`} />
      <KV k="Uçlar" v={`${endLabel(road.degreeA)} · ${endLabel(road.degreeB)}`} />
      <KV k="İnşaat bedeli" v={formatMoney(road.cost)} />
      <KV k="Haftalık bakım" v={formatMoney(road.weeklyMaintenance)} />
      <div className="section-title">Trafik</div>
      {road.traffic ? (
        <>
          <KV
            k="Akış"
            v={road.oneWay ? `${formatNumber(Math.round(road.traffic.forward))} araç/saat` : `${formatNumber(Math.round(road.traffic.forward))} → · ← ${formatNumber(Math.round(road.traffic.backward))} araç/saat`}
            testId="road-flow"
          />
          <KV k="Doluluk (en yoğun yön)" v={`%${Math.round(road.traffic.ratio * 100)}`} cls={road.traffic.ratio >= 1 ? 'text-red' : road.traffic.ratio >= 0.7 ? 'text-yellow' : 'text-green'} testId="road-congestion" />
          <div className="bar"><span className={road.traffic.ratio >= 1 ? 'fill-red' : road.traffic.ratio >= 0.7 ? 'fill-yellow' : 'fill-green'} style={{ width: `${Math.min(100, road.traffic.ratio * 100)}%` }} /></div>
          <KV k="Ortalama hız" v={`${Math.round(road.traffic.speedKmh)} km/s`} />
          {road.traffic.ratio >= 1 && <p className="hint warn-text">Kapasite aşıldı: daha geniş yol veya alternatif bağlantı yapın.</p>}
        </>
      ) : (
        <p className="hint">Trafik verisi ilk güncellemede gelir.</p>
      )}
    </>
  );
}

const STATE_LABEL = { construction: 'İnşaat hâlinde', active: 'Faal', abandoned: 'Terk edilmiş', burning: 'Yanıyor!' } as const;

function GrowableDetails({ b }: { b: BuildingInfo }) {
  const home = b.zone === ZoneType.Residential;
  return (
    <>
      <div className="level-row" data-testid="building-level">
        {[1, 2, 3].map((l) => (
          <span key={l} className={`level-pip ${l <= b.level ? 'on' : ''}`} />
        ))}
        <span>Seviye {b.level}</span>
        <span className={`chip state-${b.state}`}>{STATE_LABEL[b.state]}</span>
      </div>
      {b.state === 'construction' && (
        <>
          <div className="bar"><span className="fill-yellow" style={{ width: `${Math.round(b.progress * 100)}%` }} /></div>
          <KV k="İnşaat" v={`%${Math.round(b.progress * 100)}`} />
        </>
      )}
      <KV k={home ? 'Sakinler' : 'Çalışanlar'} v={`${b.occupants} / ${b.capacity}`} testId="building-occupants" />
      <KV k="Kategori" v={b.category} />
      {b.styleName && <KV k="Stil" v={b.styleName} />}
      {b.wealthName && <KV k="Refah" v={b.wealthName} />}
      {b.heightLimit && <KV k="Kat sınırı" v={b.heightLimit} />}
      <KV k="Alan" v={`${b.w}×${b.d} hücre`} />
      <KV k="Arazi değeri" v={b.landValue} />
      {b.groundPollution > 0 && <KV k="Kirlilik (çevre)" v={b.groundPollution} cls="text-yellow" />}
      {b.noise > 0 && <KV k="Gürültü" v={b.noise} cls={b.noise > 30 ? 'text-yellow' : undefined} testId="building-noise" />}
      {b.commuteMinutes !== null && (
        <KV
          k="İşe ulaşım"
          v={Number.isFinite(b.commuteMinutes) ? `${b.commuteMinutes.toFixed(1)} dk` : 'Rota yok'}
          cls={!Number.isFinite(b.commuteMinutes) ? 'text-red' : b.commuteMinutes > 6 ? 'text-yellow' : 'text-green'}
          testId="building-commute"
        />
      )}
      {b.travel && (
        <KV
          k="İşe gidiş"
          v={[b.travel.car >= 0.05 ? `arabayla %${Math.round(b.travel.car * 100)}` : '', b.travel.bus >= 0.05 ? `otobüsle %${Math.round(b.travel.bus * 100)}` : '', b.travel.metro >= 0.05 ? `metroyla %${Math.round(b.travel.metro * 100)}` : '', b.travel.walk >= 0.05 ? `yürüyerek / bisikletle %${Math.round(b.travel.walk * 100)}` : ''].filter(Boolean).join(' · ')}
          testId="building-travel"
        />
      )}
      {b.parking && (
        <KV
          k="Otopark"
          v={`evde ${b.parking.cars} araba · sokakta ${b.parking.streetParked}/${b.parking.streetSpaces} yer dolu${b.parking.illegal > 0 ? `, ${b.parking.illegal} kaçak park` : ''}${b.parking.unmet > 0 ? `, ${b.parking.unmet} araç yer bulamıyor` : ''}`}
          cls={b.parking.unmet + b.parking.illegal > 0 ? 'text-yellow' : undefined}
          testId="building-parking"
        />
      )}
      {b.happiness !== null && <KV k="Mutluluk" v={`%${b.happiness}`} cls={b.happiness >= 50 ? 'text-green' : 'text-yellow'} />}
      <KV k="Yol erişimi" v={b.roadAccess ? 'Var' : 'Yok — terk edilecek'} cls={b.roadAccess ? 'text-green' : 'text-red'} />
      {b.pollution > 0 && <KV k="Kirlilik üretimi" v={b.pollution} />}
      {b.dailyTax !== null && b.state === 'active' && <KV k="Vergi" v={`${formatMoney(b.dailyTax)}/gün`} cls="text-green" testId="building-tax" />}
      <Utilities b={b} />
      {b.health !== null && <KV k="Sağlık" v={`%${b.health}`} cls={b.health >= 50 ? 'text-green' : 'text-yellow'} />}
      <KV k="Suç" v={b.crime} cls={b.crime > 35 ? 'text-red' : undefined} />
      <Coverage b={b} />
      {b.quote && (
        <blockquote className="resident-quote" data-testid="resident-quote">
          “{b.quote}”
        </blockquote>
      )}
      {b.shape && <ShapeSection b={b} shape={b.shape} />}
      {b.zone > 0 && (
        <button className={`btn full ${b.heritage ? 'active' : ''}`} onClick={() => getGame()?.toggleHeritage(b.id)} title="Sit alanı: bina olduğu gibi korunur; seviye atlamaz, bölge değişse de yıkılmaz." data-testid="btn-heritage">
          {b.heritage ? 'Sit alanını kaldır' : 'Sit alanı ilan et'}
        </button>
      )}
      {b.level < 3 && b.state === 'active' && (
        <div className="levelup">
          <div className="section-title">Seviye {b.level + 1} için</div>
          {b.levelBlockers.length === 0 ? (
            <>
              <div className="notice ok">Gereksinimler karşılandı — bina kendiliğinden de büyüyecek</div>
              {b.upgradePrice !== null && (
                <button className="btn full upgrade-btn" onClick={() => getGame()?.upgradeBuilding(b.id)} data-testid="btn-upgrade">
                  <Icon name="upgrade" size={14} /> Şimdi yükselt ({formatMoney(b.upgradePrice)})
                </button>
              )}
              {b.upgradeGain && (
                <p className="hint" data-testid="upgrade-gain">
                  {b.upgradeGain.occupants > 0 ? `+${b.upgradeGain.occupants} ${b.residents > 0 ? 'kişi' : 'iş'}, ` : ''}vergi günde {formatMoney(b.upgradeGain.taxNow)} → {formatMoney(b.upgradeGain.taxNext)}
                  {b.upgradeGain.paybackDays !== null ? `, ${b.upgradeGain.paybackDays} günde kendini öder` : ''}
                </p>
              )}
            </>
          ) : (
            <ul className="notice warn">{b.levelBlockers.map((x) => <li key={x}>{x}</li>)}</ul>
          )}
        </div>
      )}
    </>
  );
}

const yes = (v: boolean | null, label: string) =>
  v === null ? null : <KV k={label} v={v ? 'Var' : 'Yok'} cls={v ? 'text-green' : 'text-red'} testId={`util-${label}`} />;

function Utilities({ b }: { b: BuildingInfo }) {
  return (
    <>
      {yes(b.utilities.power, 'Elektrik')}
      {yes(b.utilities.water, 'Su')}
      {yes(b.utilities.sewage, 'Kanalizasyon')}
      {(b.utilities.power !== null || b.utilities.water !== null) && <KV k="Tüketim" v={`${b.electricity} kW · ${b.water} m³/gün`} />}
    </>
  );
}

const COVERAGE_ROWS: [keyof BuildingInfo['coverage'], string][] = [
  ['police', 'Polis'],
  ['fire', 'İtfaiye'],
  ['health', 'Sağlık'],
  ['education', 'İlkokul'],
  ['highEducation', 'Lise'],
  ['garbage', 'Çöp'],
];

function Coverage({ b }: { b: BuildingInfo }) {
  const rows = COVERAGE_ROWS.filter(([k]) => b.coverage[k] !== undefined);
  if (rows.length === 0) return null;
  return (
    <>
      <div className="section-title">Hizmet kapsamı</div>
      <div className="coverage-grid">
        {rows.map(([k, label]) => {
          const v = b.coverage[k] ?? 0;
          return (
            <div key={k} className="cov" title={`${label}: %${Math.round(v * 100)}`}>
              <span>{label}</span>
              <div className="bar"><span className={v >= 0.6 ? 'fill-green' : v >= 0.3 ? 'fill-yellow' : 'fill-red'} style={{ width: `${Math.max(3, v * 100)}%` }} /></div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function BuildingDetails({ b }: { b: BuildingInfo }) {
  if (b.zone) return <GrowableDetails b={b} />;
  return (
    <>
      <KV k="Kategori" v={b.category} />
      <KV k="Alan" v={`${b.w}×${b.d} hücre`} />
      <KV k="Çalışan" v={formatNumber(b.workers)} />
      {b.infra.map((l) => (
        <KV key={l.label} k={l.label} v={l.value} cls={l.value.startsWith('Yok') ? 'text-red' : undefined} />
      ))}
      <Utilities b={b} />
      <KV k="Kirlilik" v={b.pollution === 0 ? 'Yok' : String(b.pollution)} />
      <KV k="Yol erişimi" v={b.roadAccess ? 'Var' : 'Yok'} cls={b.roadAccess ? 'text-green' : 'text-red'} />
      <KV k="İnşaat bedeli" v={formatMoney(b.cost)} />
      <KV k="Haftalık bakım" v={formatMoney(b.maintenance)} />
    </>
  );
}

function RoadPlanCard() {
  const plan = useGameStore((s) => s.roadPlan);
  const roadType = useGameStore((s) => s.roadType);
  const mode = useGameStore((s) => s.roadMode);
  const type = getRoadType(plan?.typeId ?? roadType);
  const hint =
    mode === 'straight'
      ? 'Başlangıç için tıklayın, bitiş için tekrar tıklayın ya da sürükleyip bırakın. Yol, bittiği yerden devam eder.'
      : mode === 'curve'
        ? 'Başlangıç → kontrol noktası → bitiş noktasına tıklayın.'
        : mode === 'free'
          ? 'Basılı tutup yolun gideceği yeri çizin, bırakınca yol kurulur. Keskin dönüşler yumuşatılır.'
          : mode === 'arc'
            ? 'Başlangıca, sonra bitişe tıklayın; imleçle yayı bükün ve tıklayın.'
            : 'Dönüştürmek istediğiniz yolun üzerine gelip tıklayın. Aynı türdeki yola tıklamak onu seçili kaplamayla yeniden kaplar.';
  return (
    <section className="panel inspector" data-testid="inspector-road">
      <div className="panel-header">
        <h3><Icon name="road" size={16} /> {type.name}</h3>
        <span className="chip">{({ straight: 'Düz', curve: 'Kavisli', free: 'Serbest', arc: 'Yay', upgrade: 'Yenile' } as const)[mode]}</span>
      </div>
      <p className="muted small">{type.description}</p>
      <KV k="Genişlik / Şerit" v={`${type.width} m · ${type.lanes}${type.oneWay ? ' (tek yön)' : ''}`} />
      <KV k="Hız / Kapasite" v={`${type.speedKmh} km/s · ${formatNumber(type.capacity)}/sa`} />
      {plan ? (
        <>
          <div className="section-title">{plan.mode === 'upgrade' ? 'Yenileme' : 'Plan'}</div>
          {plan.mode === 'upgrade' && plan.fromTypeId && <KV k="Mevcut yol" v={getRoadType(plan.fromTypeId).name} />}
          <KV k="Uzunluk" v={formatMeters(plan.length)} testId="plan-length" />
          {plan.bridgeLength > 0 && <KV k="Köprü" v={`${plan.bridge ? getBridgeStyle(plan.bridge).name + ' · ' : ''}${formatMeters(plan.bridgeLength)}`} testId="plan-bridge" />}
          {((plan.elevA ?? 0) > 0 || (plan.elevB ?? 0) > 0) && <KV k="Yükseklik" v={`${plan.elevA ?? 0} m → ${plan.elevB ?? 0} m`} testId="plan-elevation" />}
          {plan.mode !== 'upgrade' && <KV k="En yüksek eğim" v={`%${(plan.maxGrade * 100).toFixed(0)}`} />}
          {plan.junctions > 0 && <KV k="Yeni kavşak" v={plan.junctions} />}
          {plan.refund !== undefined && <KV k="Eski yol iadesi" v={formatMoney(plan.refund)} />}
          <KV k={plan.mode === 'upgrade' ? 'Net maliyet' : 'İnşaat maliyeti'} v={formatMoney(plan.cost)} cls="text-blue" testId="plan-cost" />
          <KV k="Haftalık bakım" v={formatMoney(plan.weeklyMaintenance)} />
          {plan.valid && plan.notes?.length ? <p className="hint text-yellow" data-testid="plan-notes">{plan.mode === 'upgrade' ? 'Yol genişlerken: ' : ''}{plan.notes.join(' · ')}</p> : null}
          <Errors valid={plan.valid} errors={plan.errors} okText="Geçerli — tıklayarak inşa edin" />
        </>
      ) : (
        <p className="hint">{hint}</p>
      )}
      <p className="hint">Ctrl: serbest çizim · PageUp / PageDown: yükselt / alçalt · Sağ tık / ESC: iptal</p>
    </section>
  );
}

function LinePlanCard({ kind }: { kind: 'power' | 'pipe' }) {
  const plan = useGameStore((s) => s.linePlan);
  const type = LINE_TYPES[kind];
  return (
    <section className="panel inspector" data-testid="inspector-line">
      <div className="panel-header">
        <h3><Icon name={kind === 'power' ? 'power' : 'water'} size={16} /> {type.name}</h3>
      </div>
      <p className="muted small">{type.description}</p>
      <KV k="Maliyet" v={`${formatMoney(type.costPerMeter)}/m`} />
      {plan ? (
        <>
          <KV k="Uzunluk" v={formatMeters(plan.length)} />
          <KV k="İnşaat" v={formatMoney(plan.cost)} cls="text-blue" />
          <KV k="Haftalık bakım" v={formatMoney(plan.weeklyMaintenance)} />
          {plan.valid && (plan.joins > 0 || plan.crossings > 0) && (
            <p className="hint text-green" data-testid="line-joins">
              {plan.joins > 0 ? `Mevcut hatta bağlanır (${plan.joins} uç)` : ''}
              {plan.joins > 0 && plan.crossings > 0 ? ' · ' : ''}
              {plan.crossings > 0 ? `${plan.crossings} hatla kesişip birleşir` : ''}
            </p>
          )}
          <Errors valid={plan.valid} errors={plan.errors} okText="Geçerli — tıklayarak döşeyin" />
        </>
      ) : (
        <p className="hint">Başlangıç ve bitiş noktasına tıklayın; hat bittiği yerden devam eder.</p>
      )}
      <p className="hint">{kind === 'pipe'
          ? 'Borular yeraltındadır; Su katmanında görünür. Mavi: su kaynağına bağlı, kırmızı: bağlı değil. Yeni boruyu mevcut bir borunun ucuna veya ortasına başlatıp bitirerek ağları birleştirin.'
          : 'Binalar birbirine elektrik iletir; hatlar ayrı bölgeleri bağlar. Yeni hattı mevcut bir hattın üzerinden başlatabilirsiniz.'} Sağ tık / ESC: bitir</p>
    </section>
  );
}

function BuildingPlanCard() {
  const plan = useGameStore((s) => s.buildingPlan);
  const style = useGameStore((s) => s.zoneTool.style);
  const type = useGameStore((s) => s.buildingType);
  const def = getBuilding(plan?.defId ?? type);
  return (
    <section className="panel inspector" data-testid="inspector-building-plan">
      <div className="panel-header">
        <h3><Icon name="building" size={16} /> {def.name}</h3>
        {def.unique && <span className="chip">Tek</span>}
      </div>
      <p className="muted small">{def.description}</p>
      <KV k="Alan" v={`${def.footprint[0]}×${def.footprint[1]} hücre`} />
      <KV k="Maliyet" v={formatMoney(def.zone ? growablePrice(def) : def.cost)} cls="text-blue" />
      {!def.zone && <KV k="Haftalık bakım" v={formatMoney(def.maintenance)} />}
      {def.residents > 0 && <KV k="Konut kapasitesi" v={formatNumber(def.residents)} />}
      {def.workers > 0 && <KV k="Çalışan" v={formatNumber(def.workers)} />}
      {def.zone && <KV k="Stil" v={ARCH_STYLE_DEFS[style].name} />}
      {def.zone && <p className="hint">Elle yerleştirilen bina: bölgesi kendiliğinden atanır, inşaattan sonra diğer binalar gibi yaşar ve gelişir. Yıkılırsa bedelin yarısı iade edilir.</p>}
      {def.utility?.power && <KV k="Üretim" v={`${(def.utility.power / 1000).toFixed(1)} MW`} cls="text-yellow" />}
      {def.utility?.water && <KV k="Su üretimi" v={`${def.utility.water} m³/gün`} cls="text-blue" />}
      {def.utility?.sewage && <KV k="Atık su kapasitesi" v={`${def.utility.sewage} m³/gün`} />}
      {def.service && <KV k="Kapsama / kapasite" v={`${def.service.radius * 8} m · ${formatNumber(def.service.capacity)}`} />}
      {def.pollution > 0 && <KV k="Kirlilik" v={def.pollution} cls="text-yellow" />}
      {(def.utility?.water || def.utility?.sewage) && <p className="hint">Bir su borusuna en fazla 2 hücre uzaklıkta olmalı.</p>}
      {plan?.valid && plan.bulldoze ? <p className="hint text-yellow" data-testid="plan-bulldoze">Arsadaki {plan.bulldoze} bina yıkılır (oyuncu binalarının yarı fiyatı iade edilir)</p> : null}
      {plan ? <Errors valid={plan.valid} errors={plan.errors} okText="Uygun konum — tıklayarak inşa edin" /> : <p className="hint">Binayı bir yolun kenarına yerleştirin.</p>}
      <p className="hint"><kbd>R</kbd> döndür · ön cephe yola bakmalı</p>
    </section>
  );
}

function DemolishCard() {
  const t = useGameStore((s) => s.demolishTarget);
  return (
    <section className="panel inspector" data-testid="inspector-demolish">
      <div className="panel-header">
        <h3><Icon name="demolish" size={16} /> Yıkım</h3>
      </div>
      {t ? (
        <>
          {t.kind === 'tree' ? (
            <>
              <KV k="Kesilecek" v={t.name} />
              <p className="hint">Tıklayın ya da basılı tutup sürükleyin: imlecin çevresindeki ağaçlar kesilir (ücretsiz).</p>
            </>
          ) : (
            <>
              <KV k={t.kind === 'road' ? 'Yol' : t.kind === 'building' ? 'Bina' : 'Nesne'} v={t.name} />
              <KV k="İade (%50)" v={formatMoney(t.refund)} cls="text-green" />
              <p className="hint">Yıkmak için tıklayın.</p>
            </>
          )}
        </>
      ) : (
        <p className="hint">Yıkmak istediğiniz yolun veya binanın üzerine gelin.</p>
      )}
    </section>
  );
}

export function InspectorPanel() {
  const tool = useGameStore((s) => s.tool);
  const selection = useGameStore((s) => s.selection);
  const hover = useGameStore((s) => s.hover);

  if (tool === 'road') return <RoadPlanCard />;
  if (tool === 'building' || tool === 'power' || tool === 'water' || tool === 'services') return <BuildingPlanCard />;
  if (tool === 'powerline' || tool === 'pipe') return <LinePlanCard kind={tool === 'powerline' ? 'power' : 'pipe'} />;
  if (tool === 'demolish') return <DemolishCard />;

  if (selection) {
    const title =
      selection.kind === 'cell' ? 'Seçili Arazi' : selection.kind === 'road' ? selection.road.name : selection.building.name;
    const icon = selection.kind === 'cell' ? 'target' : selection.kind === 'road' ? 'road' : 'building';
    return (
      <section className="panel inspector" data-testid={`inspector-${selection.kind}`}>
        <div className="panel-header">
          <h3><Icon name={icon} size={16} /> {title}</h3>
          <button className="icon-btn small" onClick={() => getGame()?.clearSelection()} title="Seçimi kaldır (ESC)">
            <Icon name="close" size={14} />
          </button>
        </div>
        {selection.kind === 'cell' && <CellDetails cell={selection.cell} zone={selection.zone} landValue={selection.landValue} pollution={selection.pollution} field={selection.field} />}
        {selection.kind === 'road' && <RoadDetails road={selection.road} />}
        {selection.kind === 'building' && <BuildingDetails b={selection.building} />}
        <button className="btn secondary full" onClick={() => getGame()?.focusSelection()}>
          <Icon name="target" size={14} /> Kamerayı odakla <kbd>F</kbd>
        </button>
      </section>
    );
  }

  if (hover) {
    return (
      <section className="panel inspector compact" data-testid="inspector-hover">
        <KV k="Hücre" v={`${hover.i}, ${hover.j}`} cls="mono" />
        <KV k={TERRAIN_TYPE_LABEL[hover.type]} v={`${hover.height.toFixed(1)} m · %${(hover.slope * 100).toFixed(0)}`} />
        <p className="hint">Ayrıntılar için tıklayın</p>
      </section>
    );
  }
  return null;
}
