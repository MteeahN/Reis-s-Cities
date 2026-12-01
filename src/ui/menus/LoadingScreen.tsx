import { useEffect, useState } from 'react';
import { getMap } from '../../game/data/maps';
import { seedFromText } from '../../store/gameBridge';
import { useGameStore } from '../../store/gameStore';
import { MapThumb } from './MainMenu';

/** Tips shown while the world is built (each describes a real rule of the game). */
export const LOADING_TIPS = [
  'Evler yalnızca yola bakan parsellerde gelişir; bölgeyi yolun iki yanına boyayın.',
  'Elektrik ve su sokaklardan akar: santrali ya da su kulesini bir sokağa değdirmeniz yeter.',
  'Talep çubukları (K T S O) hangi bölgeye ihtiyaç olduğunu gösterir.',
  'Sakinler iş arar: konut kadar ticaret ve sanayi bölgesi de açın.',
  'Sanayi gürültü ve kirlilik yayar; evlerle arasında biraz mesafe bırakın.',
  'Bir binaya tıklayınca sakinlerin derdini, işe nasıl gittiklerini ve otopark durumunu görürsünüz.',
  'Bina panelindeki Biçim bölümüyle kat ekleyebilir, parseli genişletebilir, kanat çıkarabilirsiniz.',
  'Onay oranınız 30 gün boyunca %20’nin altında kalırsa görevden alınırsınız.',
  'Fermanlar onayı hızla yükseltir ama her birinin bekleme süresi vardır.',
  'Hizmet bütçelerini kısmak para kazandırır ama kapsamayı ve onayı düşürür.',
  'Çöp toplanmayan mahalleler mutsuz olur; nüfus artınca çöp deposu kurun.',
  'Otobüs hatları arabayı bırakanları taşır, trafiği ve park sorununu azaltır.',
  'Sit alanı ilan edilen bina korunur: seviye atlamaz, bölge değişse de yıkılmaz.',
  'Ctrl+Z ile son yapı işlemini geri alabilirsiniz.',
  'Bir araca tıklarsanız kamera onu takip eder.',
];

const TIP_SECONDS = 5;

export function LoadingScreen() {
  const { fraction, label } = useGameStore((s) => s.loading);
  const cityName = useGameStore((s) => s.cityName);
  const save = useGameStore((s) => s.pendingLoad);
  const seedText = useGameStore((s) => s.seedText);
  const newMap = useGameStore((s) => s.newMap);
  const newCover = useGameStore((s) => s.newCover);
  const [tip, setTip] = useState(() => Math.floor(Math.random() * LOADING_TIPS.length));
  useEffect(() => {
    const t = window.setInterval(() => setTip((k) => (k + 1) % LOADING_TIPS.length), TIP_SECONDS * 1000);
    return () => window.clearInterval(t);
  }, []);
  const seed = save ? save.seed : seedFromText(seedText || '0');
  const map = save ? (save.map ?? 'river') : newMap;
  const cover = save ? (save.cover ?? 'natural') : newCover;
  return (
    <div className="loading-screen" data-testid="loading">
      <div className="loading-card">
        <div className="loading-map">
          <MapThumb seed={seed} map={map} cover={cover} size={132} />
          <small>{getMap(map).name}</small>
        </div>
        <h2>{cityName}</h2>
        <div className="progress">
          <span style={{ width: `${Math.round(fraction * 100)}%` }} />
        </div>
        <p>{label || 'Hazırlanıyor'}…</p>
        <p className="loading-tip" key={tip} data-testid="loading-tip">
          <strong>İpucu:</strong> {LOADING_TIPS[tip]}
        </p>
      </div>
    </div>
  );
}

export function ErrorScreen() {
  const error = useGameStore((s) => s.error);
  const set = useGameStore((s) => s.set);
  return (
    <div className="loading-screen">
      <div className="loading-card panel">
        <h2>Oyun başlatılamadı</h2>
        <p className="text-red">{error}</p>
        <p className="muted small">Tarayıcınızın WebGL 2 desteklediğinden ve donanım hızlandırmanın açık olduğundan emin olun.</p>
        <button className="btn primary" onClick={() => set({ screen: 'menu', error: null })}>
          Ana menü
        </button>
      </div>
    </div>
  );
}
