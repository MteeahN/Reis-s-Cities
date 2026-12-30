import { useGameStore } from '../../store/gameStore';
import { Icon } from '../components/Icon';
import { tr } from '../../i18n';

export const KEY_GROUPS: { title: string; rows: [string, string][] }[] = [
  {
    title: tr('Kamera'),
    rows: [
      [tr('W A S D / Oklar'), tr('Kamerayı hareket ettir (Shift: hızlı)')],
      [tr('Fare tekerleği'), tr('İmlece doğru yakınlaş / uzaklaş')],
      [tr('Sağ fare + sürükle'), tr('Döndür ve eğ')],
      [tr('Orta fare + sürükle'), tr('Haritayı kaydır')],
      ['Q / E', tr('Sola / sağa döndür')],
      [tr('C / Home'), tr('Şehir merkezine dön')],
      ['F', tr('Seçili alana odaklan')],
      ['F2', tr('Yavaş kamera (video çekimi için)')],
    ],
  },
  {
    title: tr('Araçlar'),
    rows: [
      [tr('Sol fare'), tr('Seç / yerleştir')],
      ['V', tr('Seçim aracı')],
      ['Y', tr('Yol aracı')],
      ['Z', tr('Bölgeleme aracı')],
      ['[ / ]', tr('Fırça boyutu / parsel derinliği')],
      ['B', tr('Bina aracı')],
      ['P / U / J', tr('Elektrik / Su / Hizmetler')],
      ['L', tr('Bilgi katmanları')],
      ['T', tr('Trafik yoğunluğu katmanı')],
      ['X / Delete', tr('Yıkım aracı')],
      ['M', tr('Bina taşıma aracı (R ile döndür)')],
      ['Ctrl+Z / Ctrl+Y', tr('Bina işlemini geri al / yinele')],
      ['R', tr('Binayı döndür')],
      [tr('Ctrl (yol)'), tr('Izgara ve açı yakalamayı kapat')],
      [tr('Sağ tık (yol)'), tr('Çizimi iptal et')],
      ['ESC', tr('İşlemi iptal et / araçtan çık')],
      ['G', tr('Izgarayı göster / gizle')],
    ],
  },
  {
    title: tr('Zaman'),
    rows: [
      ['Space', tr('Duraklat / devam et')],
      ['1 / 2 / 3', tr('Normal / 2x / 3x hız')],
      ['K', tr('Trafik düzenleme (tek yön, lamba, dur levhası, döner kavşak; Tab: mod)')],
      ['E', tr('Arazi: yükselt, alçalt, düzle, yumuşat, gölet ( [ / ] fırça)')],
      ['Q', tr('Zemin kaplama (parke, karo, tuğla, çakıl, kum, çim, ahşap)')],
      ['N', tr('Süsler: bank, çardak, havuz, oyun alanı… (R: döndür)')],
      ['O', tr('Otobüs: durak koy, hat çiz (Tab: mod, Enter: hattı aç); garaj gerekir, panelden hat düzenlenir')],
      ['I', tr('Şehirde yürü: WASD yürü, Shift koş, tıklayıp fareyle bak, Esc çık')],
      [tr('V (yürürken)'), tr('Birinci / üçüncü şahıs')],
      [tr('F (yürürken)'), tr('Arabaya bin / in: W/S gaz-fren, A/D direksiyon, Boşluk el freni')],
      [tr('Metro aracı'), tr('İstasyonlara sırayla tıkla, Enter: hattı kur, Backspace: son istasyonu sil, Esc: baştan')],
      [tr('Çiftlik aracı'), tr('Ürün seç, sürükleyerek tarla çiz')],
      [tr('Süsler'), tr('Tek / Sıra / Serpme; ayna açıkken Shift+tık: ayna çizgisini taşı')],
      [tr('Fotoğraf modu'), tr('Üst çubuktaki kamera; Esc çıkar')],
      ['PageUp / PageDown', tr('Yol aracında yolu yükselt / alçalt')],
      ['Ctrl+S', tr('Şehri kaydet')],
      ['H / F1', tr('Bu pencere')],
    ],
  },
];

export function HelpOverlay() {
  const open = useGameStore((s) => s.helpOpen);
  const set = useGameStore((s) => s.set);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={() => set({ helpOpen: false })}>
      <div className="panel modal" role="dialog" aria-label={tr('Kontroller')} onClick={(e) => e.stopPropagation()} data-testid="help">
        <div className="panel-header">
          <h3><Icon name="help" size={16} />{tr(' Kontroller')}</h3>
          <button className="icon-btn small" onClick={() => set({ helpOpen: false })} title={tr('Kapat')}>
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="help-grid">
          {KEY_GROUPS.map((g) => (
            <div key={g.title}>
              <div className="section-title">{g.title}</div>
              {g.rows.map(([k, v]) => (
                <div className="help-row" key={k}>
                  <kbd>{k}</kbd>
                  <span>{v}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
