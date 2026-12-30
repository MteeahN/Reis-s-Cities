import { ARCH_STYLE_DEFS } from '../../game/data/styles';
import type { BuildingInfo, FieldInfo, RoadInfo, ShapeOption, YardInfo } from '../../game/core/events';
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
import { tr } from '../../i18n';

/** Hand-shaping a growable: storeys, look, lot and wings, each with its price. */
function ShapeSection({ b, shape }: { b: BuildingInfo; shape: NonNullable<BuildingInfo['shape']> }) {
  const unit = b.residents > 0 ? tr('kişi') : tr('iş');
  const tip = (o: ShapeOption) => o.error ?? `${formatNumber(o.capacity)} ${unit}${o.price > 0 ? `, ${formatMoney(o.price)}` : tr(', ücretsiz')}`;
  const Step = ({ o, label, change, testId }: { o: ShapeOption; label: string; change: Parameters<NonNullable<ReturnType<typeof getGame>>['reshapeBuilding']>[1]; testId: string }) => (
    <button className="btn small shape-step" disabled={!!o.error} title={tip(o)} onClick={() => getGame()?.reshapeBuilding(b.id, change)} data-testid={testId}>
      {label}
    </button>
  );
  const o = shape.options;
  const [w, d] = shape.size;
  return (
    <div className="shape-section" data-testid="shape-section">
      <div className="section-title">{tr('Biçim')}</div>
      <div className="shape-row">
        <span>{tr('Kat')}</span>
        <Step o={o.floorsDown} label="−" change={{ floors: shape.floors - 1 }} testId="shape-floors-down" />
        <b data-testid="shape-floors">{shape.floors}</b>
        <Step o={o.floorsUp} label="+" change={{ floors: shape.floors + 1 }} testId="shape-floors-up" />
      </div>
      <div className="shape-row">
        <span>{tr('Görünüş')}</span>
        <button className="btn small shape-step" title={tr('Ücretsiz')} onClick={() => getGame()?.reshapeBuilding(b.id, { variant: (shape.variant + shape.variants - 1) % shape.variants })} data-testid="shape-variant-prev">‹</button>
        <b data-testid="shape-variant">{shape.variant + 1} / {shape.variants}</b>
        <button className="btn small shape-step" title={tr('Ücretsiz')} onClick={() => getGame()?.reshapeBuilding(b.id, { variant: (shape.variant + 1) % shape.variants })} data-testid="shape-variant-next">›</button>
      </div>
      <div className="shape-row">
        <span>{tr('Cephe')}</span>
        <Step o={o.narrower} label="−" change={{ size: [w - 1, d] }} testId="shape-narrower" />
        <b>{w}{tr(' kare')}</b>
        <Step o={o.wider} label="+" change={{ size: [w + 1, d] }} testId="shape-wider" />
      </div>
      <div className="shape-row">
        <span>{tr('Derinlik')}</span>
        <Step o={o.shallower} label="−" change={{ size: [w, d - 1] }} testId="shape-shallower" />
        <b>{d}{tr(' kare')}</b>
        <Step o={o.deeper} label="+" change={{ size: [w, d + 1] }} testId="shape-deeper" />
      </div>
      <div className="shape-row">
        <span>{tr('Kanat')}</span>
        {(['L', 'T', 'U'] as const).map((k) => (
          <button key={k} className={`btn small shape-step ${shape.wings === k ? 'active' : ''}`} disabled={shape.wings !== k && !!o[`wings${k}`].error} title={tip(o[`wings${k}`])} onClick={() => getGame()?.reshapeBuilding(b.id, { wings: shape.wings === k ? undefined : k })} data-testid={`shape-wings-${k}`}>
            {k}
          </button>
        ))}
      </div>
      <p className="hint">{tr('Büyütmenin bedeli eklenen yerle orantılı; görünüş ücretsiz. Kütlesi elle değişen bina kendiliğinden büyümez.')}</p>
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

const yardName = (y: YardInfo) => (y.kind === 'garden' ? tr('Site bahçesi') : tr('İç avlu'));

function CellDetails({ cell, zone, landValue, pollution, field, yard }: { cell: CellInfo; zone: number; landValue: number; pollution: number; field?: FieldInfo; yard?: YardInfo }) {
  return (
    <>
      {yard && (
        <>
          <KV k={yardName(yard)} v={tr`${formatNumber(yard.area)} m²`} testId="cell-yard" />
          <KV k={tr('Paylaşan bina')} v={yard.buildings} />
          <KV k={tr('Çevreye katkısı')} v={tr`arazi değeri +${yard.worth}`} cls="text-green" />
          <p className="hint">{tr('Buraya yol ulaşmıyor: çevredeki binaların ortak alanı. Bina isterseniz önce yol çizin.')}</p>
        </>
      )}
      {field && (
        <>
          <KV k={tr('Tarla')} v={field.crop} testId="field-crop" />
          <KV k={tr('Büyüme')} v={tr`%${Math.round(field.growth * 100)}`} />
          <KV k={tr('Toprak verimi')} v={tr`%${Math.round(field.fertility * 100)}`} cls={field.fertility >= 0.9 ? 'text-green' : field.fertility < 0.6 ? 'text-yellow' : undefined} />
          <KV k={tr('Bakım')} v={field.care > 0 ? tr`%${Math.round(field.care * 100)}` : tr('Yakında çiftlik evi yok')} cls={field.care > 0 ? undefined : 'text-red'} />
          {field.daysLeft !== null && <KV k={tr('Hasada')} v={tr`${field.daysLeft.toFixed(1)} gün`} />}
        </>
      )}
      <KV k={tr('Bölge')} v={zone ? getZone(zone as ZoneKind).name : tr('Yok')} />
      <KV k={tr('Arazi değeri')} v={landValue} testId="cell-land-value" />
      {pollution > 0 && <KV k={tr('Kirlilik')} v={pollution} cls="text-yellow" />}
      <KV k={tr('Hücre')} v={`${cell.i}, ${cell.j}`} cls="mono" />
      <KV k="Chunk" v={`${cell.chunkX}, ${cell.chunkZ}`} cls="mono" />
      <KV k={tr('Arazi tipi')} v={TERRAIN_TYPE_LABEL[cell.type]} />
      <KV k={tr('Yükseklik')} v={`${cell.height.toFixed(1)} m`} />
      <KV k={tr('Eğim')} v={tr`%${(cell.slope * 100).toFixed(0)}`} />
      <KV k={tr('Mülkiyet')} v={cell.unlocked ? tr('Şehre ait') : tr('Satın alınmamış')} cls={cell.unlocked ? 'text-green' : 'text-yellow'} />
      <KV
        k={tr('İnşaat')}
        v={!cell.unlocked ? tr('Arazi kilitli') : cell.buildable ? tr('Uygun') : tr('Uygun değil')}
        cls={cell.buildable && cell.unlocked ? 'text-green' : 'text-red'}
      />
    </>
  );
}

function RoadDetails({ road }: { road: RoadInfo }) {
  const endLabel = (d: number) => (d === 1 ? tr('çıkmaz') : d === 2 ? tr('bağlantı') : tr`${d} yollu kavşak`);
  return (
    <>
      <KV k={tr('Uzunluk')} v={formatMeters(road.length)} />
      <KV k={tr('Genişlik / Şerit')} v={`${road.width} m · ${road.lanes}${road.oneWay ? tr(' (tek yön)') : ''}`} />
      <KV k={tr('Hız sınırı')} v={tr`${road.speedKmh} km/s`} />
      <KV k={tr('Kapasite')} v={tr`${formatNumber(road.capacity)} araç/saat`} />
      <KV k={tr('Uçlar')} v={`${endLabel(road.degreeA)} · ${endLabel(road.degreeB)}`} />
      <KV k={tr('İnşaat bedeli')} v={formatMoney(road.cost)} />
      <KV k={tr('Haftalık bakım')} v={formatMoney(road.weeklyMaintenance)} />
      <div className="section-title">{tr('Trafik')}</div>
      {road.traffic ? (
        <>
          <KV
            k={tr('Akış')}
            v={road.oneWay ? tr`${formatNumber(Math.round(road.traffic.forward))} araç/saat` : tr`${formatNumber(Math.round(road.traffic.forward))} → · ← ${formatNumber(Math.round(road.traffic.backward))} araç/saat`}
            testId="road-flow"
          />
          <KV k={tr('Doluluk (en yoğun yön)')} v={tr`%${Math.round(road.traffic.ratio * 100)}`} cls={road.traffic.ratio >= 1 ? 'text-red' : road.traffic.ratio >= 0.7 ? 'text-yellow' : 'text-green'} testId="road-congestion" />
          <div className="bar"><span className={road.traffic.ratio >= 1 ? 'fill-red' : road.traffic.ratio >= 0.7 ? 'fill-yellow' : 'fill-green'} style={{ width: `${Math.min(100, road.traffic.ratio * 100)}%` }} /></div>
          <KV k={tr('Ortalama hız')} v={tr`${Math.round(road.traffic.speedKmh)} km/s`} />
          {road.traffic.ratio >= 1 && <p className="hint warn-text">{tr('Kapasite aşıldı: daha geniş yol veya alternatif bağlantı yapın.')}</p>}
        </>
      ) : (
        <p className="hint">{tr('Trafik verisi ilk güncellemede gelir.')}</p>
      )}
    </>
  );
}

const STATE_LABEL = { construction: tr('İnşaat hâlinde'), active: tr('Faal'), abandoned: tr('Terk edilmiş'), burning: tr('Yanıyor!') } as const;

function GrowableDetails({ b }: { b: BuildingInfo }) {
  const home = b.zone === ZoneType.Residential;
  return (
    <>
      <div className="level-row" data-testid="building-level">
        {[1, 2, 3].map((l) => (
          <span key={l} className={`level-pip ${l <= b.level ? 'on' : ''}`} />
        ))}
        <span>{tr('Seviye ')}{b.level}</span>
        <span className={`chip state-${b.state}`}>{STATE_LABEL[b.state]}</span>
      </div>
      {b.state === 'construction' && (
        <>
          <div className="bar"><span className="fill-yellow" style={{ width: `${Math.round(b.progress * 100)}%` }} /></div>
          <KV k={tr('İnşaat')} v={tr`%${Math.round(b.progress * 100)}`} />
        </>
      )}
      <KV k={home ? tr('Sakinler') : tr('Çalışanlar')} v={`${b.occupants} / ${b.capacity}`} testId="building-occupants" />
      <KV k={tr('Kategori')} v={b.category} />
      {b.styleName && <KV k={tr('Stil')} v={b.styleName} />}
      {b.wealthName && <KV k={tr('Refah')} v={b.wealthName} />}
      {b.heightLimit && <KV k={tr('Kat sınırı')} v={b.heightLimit} />}
      <KV k={tr('Alan')} v={tr`${b.w}×${b.d} hücre`} />
      <KV k={tr('Arazi değeri')} v={b.landValue} />
      {b.groundPollution > 0 && <KV k={tr('Kirlilik (çevre)')} v={b.groundPollution} cls="text-yellow" />}
      {b.noise > 0 && <KV k={tr('Gürültü')} v={b.noise} cls={b.noise > 30 ? 'text-yellow' : undefined} testId="building-noise" />}
      {b.commuteMinutes !== null && (
        <KV
          k={tr('İşe ulaşım')}
          v={Number.isFinite(b.commuteMinutes) ? tr`${b.commuteMinutes.toFixed(1)} dk` : tr('Rota yok')}
          cls={!Number.isFinite(b.commuteMinutes) ? 'text-red' : b.commuteMinutes > 6 ? 'text-yellow' : 'text-green'}
          testId="building-commute"
        />
      )}
      {b.travel && (
        <KV
          k={tr('İşe gidiş')}
          v={[b.travel.car >= 0.05 ? tr`arabayla %${Math.round(b.travel.car * 100)}` : '', b.travel.bus >= 0.05 ? tr`otobüsle %${Math.round(b.travel.bus * 100)}` : '', b.travel.metro >= 0.05 ? tr`metroyla %${Math.round(b.travel.metro * 100)}` : '', b.travel.walk >= 0.05 ? tr`yürüyerek / bisikletle %${Math.round(b.travel.walk * 100)}` : ''].filter(Boolean).join(' · ')}
          testId="building-travel"
        />
      )}
      {b.parking && (
        <KV
          k={tr('Otopark')}
          v={tr`evde ${b.parking.cars} araba · sokakta ${b.parking.streetParked}/${b.parking.streetSpaces} yer dolu${b.parking.illegal > 0 ? tr`, ${b.parking.illegal} kaçak park` : ''}${b.parking.unmet > 0 ? tr`, ${b.parking.unmet} araç yer bulamıyor` : ''}`}
          cls={b.parking.unmet + b.parking.illegal > 0 ? 'text-yellow' : undefined}
          testId="building-parking"
        />
      )}
      {b.happiness !== null && <KV k={tr('Mutluluk')} v={tr`%${b.happiness}`} cls={b.happiness >= 50 ? 'text-green' : 'text-yellow'} />}
      <KV k={tr('Yol erişimi')} v={b.roadAccess ? tr('Var') : tr('Yok — terk edilecek')} cls={b.roadAccess ? 'text-green' : 'text-red'} />
      {b.yard && <KV k={yardName(b.yard)} v={tr`${b.yard.buildings} binayla ortak · arazi değeri +${b.yard.worth}`} cls="text-green" testId="building-yard" />}
      {b.pollution > 0 && <KV k={tr('Kirlilik üretimi')} v={b.pollution} />}
      {b.dailyTax !== null && b.state === 'active' && <KV k={tr('Vergi')} v={tr`${formatMoney(b.dailyTax)}/gün`} cls="text-green" testId="building-tax" />}
      <Utilities b={b} />
      {b.health !== null && <KV k={tr('Sağlık')} v={tr`%${b.health}`} cls={b.health >= 50 ? 'text-green' : 'text-yellow'} />}
      <KV k={tr('Suç')} v={b.crime} cls={b.crime > 35 ? 'text-red' : undefined} />
      <Coverage b={b} />
      {b.quote && (
        <blockquote className="resident-quote" data-testid="resident-quote">
          “{b.quote}”
        </blockquote>
      )}
      {b.shape && <ShapeSection b={b} shape={b.shape} />}
      {b.zone > 0 && (
        <button className={`btn full ${b.heritage ? 'active' : ''}`} onClick={() => getGame()?.toggleHeritage(b.id)} title={tr('Sit alanı: bina olduğu gibi korunur; seviye atlamaz, bölge değişse de yıkılmaz.')} data-testid="btn-heritage">
          {b.heritage ? tr('Sit alanını kaldır') : tr('Sit alanı ilan et')}
        </button>
      )}
      {b.level < 3 && b.state === 'active' && (
        <div className="levelup">
          <div className="section-title">{tr('Seviye ')}{b.level + 1}{tr(' için')}</div>
          {b.levelBlockers.length === 0 ? (
            <>
              <div className="notice ok">{tr('Gereksinimler karşılandı — bina kendiliğinden de büyüyecek')}</div>
              {b.upgradePrice !== null && (
                <button className="btn full upgrade-btn" onClick={() => getGame()?.upgradeBuilding(b.id)} data-testid="btn-upgrade">
                  <Icon name="upgrade" size={14} />{tr(' Şimdi yükselt (')}{formatMoney(b.upgradePrice)})
                </button>
              )}
              {b.upgradeGain && (
                <p className="hint" data-testid="upgrade-gain">
                  {b.upgradeGain.occupants > 0 ? `+${b.upgradeGain.occupants} ${b.residents > 0 ? tr('kişi') : tr('iş')}, ` : ''}{tr('vergi günde ')}{formatMoney(b.upgradeGain.taxNow)} → {formatMoney(b.upgradeGain.taxNext)}
                  {b.upgradeGain.paybackDays !== null ? tr`, ${b.upgradeGain.paybackDays} günde kendini öder` : ''}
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
  v === null ? null : <KV k={label} v={v ? tr('Var') : tr('Yok')} cls={v ? 'text-green' : 'text-red'} testId={`util-${label}`} />;

function Utilities({ b }: { b: BuildingInfo }) {
  return (
    <>
      {yes(b.utilities.power, tr('Elektrik'))}
      {yes(b.utilities.water, tr('Su'))}
      {yes(b.utilities.sewage, tr('Kanalizasyon'))}
      {(b.utilities.power !== null || b.utilities.water !== null) && <KV k={tr('Tüketim')} v={tr`${b.electricity} kW · ${b.water} m³/gün`} />}
    </>
  );
}

const COVERAGE_ROWS: [keyof BuildingInfo['coverage'], string][] = [
  ['police', tr('Polis')],
  ['fire', tr('İtfaiye')],
  ['health', tr('Sağlık')],
  ['education', tr('İlkokul')],
  ['highEducation', tr('Lise')],
  ['garbage', tr('Çöp')],
];

function Coverage({ b }: { b: BuildingInfo }) {
  const rows = COVERAGE_ROWS.filter(([k]) => b.coverage[k] !== undefined);
  if (rows.length === 0) return null;
  return (
    <>
      <div className="section-title">{tr('Hizmet kapsamı')}</div>
      <div className="coverage-grid">
        {rows.map(([k, label]) => {
          const v = b.coverage[k] ?? 0;
          return (
            <div key={k} className="cov" title={tr`${label}: %${Math.round(v * 100)}`}>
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
      <KV k={tr('Kategori')} v={b.category} />
      <KV k={tr('Alan')} v={tr`${b.w}×${b.d} hücre`} />
      <KV k={tr('Çalışan')} v={formatNumber(b.workers)} />
      {b.infra.map((l) => (
        <KV key={l.label} k={l.label} v={l.value} cls={l.value.startsWith(tr('Yok')) ? 'text-red' : undefined} />
      ))}
      <Utilities b={b} />
      <KV k={tr('Kirlilik')} v={b.pollution === 0 ? tr('Yok') : String(b.pollution)} />
      <KV k={tr('Yol erişimi')} v={b.roadAccess ? tr('Var') : tr('Yok')} cls={b.roadAccess ? 'text-green' : 'text-red'} />
      <KV k={tr('İnşaat bedeli')} v={formatMoney(b.cost)} />
      <KV k={tr('Haftalık bakım')} v={formatMoney(b.maintenance)} />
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
      ? tr('Başlangıç için tıklayın, bitiş için tekrar tıklayın ya da sürükleyip bırakın. Yol, bittiği yerden devam eder.')
      : mode === 'curve'
        ? tr('Başlangıç → kontrol noktası → bitiş noktasına tıklayın.')
        : mode === 'free'
          ? tr('Basılı tutup yolun gideceği yeri çizin, bırakınca yol kurulur. Keskin dönüşler yumuşatılır.')
          : mode === 'arc'
            ? tr('Başlangıca, sonra bitişe tıklayın; imleçle yayı bükün ve tıklayın.')
            : tr('Dönüştürmek istediğiniz yolun üzerine gelip tıklayın. Aynı türdeki yola tıklamak onu seçili kaplamayla yeniden kaplar.');
  return (
    <section className="panel inspector" data-testid="inspector-road">
      <div className="panel-header">
        <h3><Icon name="road" size={16} /> {type.name}</h3>
        <span className="chip">{({ straight: tr('Düz'), curve: tr('Kavisli'), free: tr('Serbest'), arc: tr('Yay'), upgrade: tr('Yenile') } as const)[mode]}</span>
      </div>
      <p className="muted small">{type.description}</p>
      <KV k={tr('Genişlik / Şerit')} v={`${type.width} m · ${type.lanes}${type.oneWay ? tr(' (tek yön)') : ''}`} />
      <KV k={tr('Hız / Kapasite')} v={tr`${type.speedKmh} km/s · ${formatNumber(type.capacity)}/sa`} />
      {plan ? (
        <>
          <div className="section-title">{plan.mode === 'upgrade' ? tr('Yenileme') : 'Plan'}</div>
          {plan.mode === 'upgrade' && plan.fromTypeId && <KV k={tr('Mevcut yol')} v={getRoadType(plan.fromTypeId).name} />}
          <KV k={tr('Uzunluk')} v={formatMeters(plan.length)} testId="plan-length" />
          {plan.bridgeLength > 0 && <KV k={tr('Köprü')} v={`${plan.bridge ? getBridgeStyle(plan.bridge).name + ' · ' : ''}${formatMeters(plan.bridgeLength)}`} testId="plan-bridge" />}
          {((plan.elevA ?? 0) > 0 || (plan.elevB ?? 0) > 0) && <KV k={tr('Yükseklik')} v={`${plan.elevA ?? 0} m → ${plan.elevB ?? 0} m`} testId="plan-elevation" />}
          {plan.mode !== 'upgrade' && <KV k={tr('En yüksek eğim')} v={tr`%${(plan.maxGrade * 100).toFixed(0)}`} />}
          {plan.junctions > 0 && <KV k={tr('Yeni kavşak')} v={plan.junctions} />}
          {plan.refund !== undefined && <KV k={tr('Eski yol iadesi')} v={formatMoney(plan.refund)} />}
          <KV k={plan.mode === 'upgrade' ? tr('Net maliyet') : tr('İnşaat maliyeti')} v={formatMoney(plan.cost)} cls="text-blue" testId="plan-cost" />
          <KV k={tr('Haftalık bakım')} v={formatMoney(plan.weeklyMaintenance)} />
          {plan.valid && plan.notes?.length ? <p className="hint text-yellow" data-testid="plan-notes">{plan.mode === 'upgrade' ? tr('Yol genişlerken: ') : ''}{plan.notes.join(' · ')}</p> : null}
          <Errors valid={plan.valid} errors={plan.errors} okText={tr('Geçerli — tıklayarak inşa edin')} />
        </>
      ) : (
        <p className="hint">{hint}</p>
      )}
      <p className="hint">{tr('Ctrl: serbest çizim · PageUp / PageDown: yükselt / alçalt · Sağ tık / ESC: iptal')}</p>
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
      <KV k={tr('Maliyet')} v={`${formatMoney(type.costPerMeter)}/m`} />
      {plan ? (
        <>
          <KV k={tr('Uzunluk')} v={formatMeters(plan.length)} />
          <KV k={tr('İnşaat')} v={formatMoney(plan.cost)} cls="text-blue" />
          <KV k={tr('Haftalık bakım')} v={formatMoney(plan.weeklyMaintenance)} />
          {plan.valid && (plan.joins > 0 || plan.crossings > 0) && (
            <p className="hint text-green" data-testid="line-joins">
              {plan.joins > 0 ? tr`Mevcut hatta bağlanır (${plan.joins} uç)` : ''}
              {plan.joins > 0 && plan.crossings > 0 ? ' · ' : ''}
              {plan.crossings > 0 ? tr`${plan.crossings} hatla kesişip birleşir` : ''}
            </p>
          )}
          <Errors valid={plan.valid} errors={plan.errors} okText={tr('Geçerli — tıklayarak döşeyin')} />
        </>
      ) : (
        <p className="hint">{tr('Başlangıç ve bitiş noktasına tıklayın; hat bittiği yerden devam eder.')}</p>
      )}
      <p className="hint">{kind === 'pipe'
          ? tr('Borular yeraltındadır; Su katmanında görünür. Mavi: su kaynağına bağlı, kırmızı: bağlı değil. Yeni boruyu mevcut bir borunun ucuna veya ortasına başlatıp bitirerek ağları birleştirin.')
          : tr('Binalar birbirine elektrik iletir; hatlar ayrı bölgeleri bağlar. Yeni hattı mevcut bir hattın üzerinden başlatabilirsiniz.')}{tr(' Sağ tık / ESC: bitir')}</p>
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
        {def.unique && <span className="chip">{tr('Tek')}</span>}
      </div>
      <p className="muted small">{def.description}</p>
      <KV k={tr('Alan')} v={tr`${def.footprint[0]}×${def.footprint[1]} hücre`} />
      <KV k={tr('Maliyet')} v={formatMoney(def.zone ? growablePrice(def) : def.cost)} cls="text-blue" />
      {!def.zone && <KV k={tr('Haftalık bakım')} v={formatMoney(def.maintenance)} />}
      {def.residents > 0 && <KV k={tr('Konut kapasitesi')} v={formatNumber(def.residents)} />}
      {def.workers > 0 && <KV k={tr('Çalışan')} v={formatNumber(def.workers)} />}
      {def.zone && <KV k={tr('Stil')} v={ARCH_STYLE_DEFS[style].name} />}
      {def.zone && <p className="hint">{tr('Elle yerleştirilen bina: bölgesi kendiliğinden atanır, inşaattan sonra diğer binalar gibi yaşar ve gelişir. Yıkılırsa bedelin yarısı iade edilir.')}</p>}
      {def.utility?.power && <KV k={tr('Üretim')} v={`${(def.utility.power / 1000).toFixed(1)} MW`} cls="text-yellow" />}
      {def.utility?.water && <KV k={tr('Su üretimi')} v={tr`${def.utility.water} m³/gün`} cls="text-blue" />}
      {def.utility?.sewage && <KV k={tr('Atık su kapasitesi')} v={tr`${def.utility.sewage} m³/gün`} />}
      {def.service && <KV k={tr('Kapsama / kapasite')} v={`${def.service.radius * 8} m · ${formatNumber(def.service.capacity)}`} />}
      {def.pollution > 0 && <KV k={tr('Kirlilik')} v={def.pollution} cls="text-yellow" />}
      {(def.utility?.water || def.utility?.sewage) && <p className="hint">{tr('Bir su borusuna en fazla 2 hücre uzaklıkta olmalı.')}</p>}
      {plan?.valid && plan.bulldoze ? <p className="hint text-yellow" data-testid="plan-bulldoze">{tr('Arsadaki ')}{plan.bulldoze}{tr(' bina yıkılır (oyuncu binalarının yarı fiyatı iade edilir)')}</p> : null}
      {plan ? <Errors valid={plan.valid} errors={plan.errors} okText={tr('Uygun konum — tıklayarak inşa edin')} /> : <p className="hint">{tr('Binayı bir yolun kenarına yerleştirin.')}</p>}
      <p className="hint"><kbd>R</kbd>{tr(' döndür · ön cephe yola bakmalı')}</p>
    </section>
  );
}

function DemolishCard() {
  const t = useGameStore((s) => s.demolishTarget);
  return (
    <section className="panel inspector" data-testid="inspector-demolish">
      <div className="panel-header">
        <h3><Icon name="demolish" size={16} />{tr(' Yıkım')}</h3>
      </div>
      {t ? (
        <>
          {t.kind === 'tree' ? (
            <>
              <KV k={tr('Kesilecek')} v={t.name} />
              <p className="hint">{tr('Tıklayın ya da basılı tutup sürükleyin: imlecin çevresindeki ağaçlar kesilir (ücretsiz).')}</p>
            </>
          ) : (
            <>
              <KV k={t.kind === 'road' ? tr('Yol') : t.kind === 'building' ? tr('Bina') : tr('Nesne')} v={t.name} />
              <KV k={tr('İade (%50)')} v={formatMoney(t.refund)} cls="text-green" />
              <p className="hint">{tr('Yıkmak için tıklayın.')}</p>
            </>
          )}
        </>
      ) : (
        <p className="hint">{tr('Yıkmak istediğiniz yolun veya binanın üzerine gelin.')}</p>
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
      selection.kind === 'cell' ? tr('Seçili Arazi') : selection.kind === 'road' ? selection.road.name : selection.building.name;
    const icon = selection.kind === 'cell' ? 'target' : selection.kind === 'road' ? 'road' : 'building';
    return (
      <section className="panel inspector" data-testid={`inspector-${selection.kind}`}>
        <div className="panel-header">
          <h3><Icon name={icon} size={16} /> {title}</h3>
          <button className="icon-btn small" onClick={() => getGame()?.clearSelection()} title={tr('Seçimi kaldır (ESC)')}>
            <Icon name="close" size={14} />
          </button>
        </div>
        {selection.kind === 'cell' && <CellDetails cell={selection.cell} zone={selection.zone} landValue={selection.landValue} pollution={selection.pollution} field={selection.field} yard={selection.yard} />}
        {selection.kind === 'road' && <RoadDetails road={selection.road} />}
        {selection.kind === 'building' && <BuildingDetails b={selection.building} />}
        <button className="btn secondary full" onClick={() => getGame()?.focusSelection()}>
          <Icon name="target" size={14} />{tr(' Kamerayı odakla ')}<kbd>F</kbd>
        </button>
      </section>
    );
  }

  if (hover) {
    return (
      <section className="panel inspector compact" data-testid="inspector-hover">
        <KV k={tr('Hücre')} v={`${hover.i}, ${hover.j}`} cls="mono" />
        <KV k={TERRAIN_TYPE_LABEL[hover.type]} v={tr`${hover.height.toFixed(1)} m · %${(hover.slope * 100).toFixed(0)}`} />
        <p className="hint">{tr('Ayrıntılar için tıklayın')}</p>
      </section>
    );
  }
  return null;
}
