import { getGame } from '../../store/gameBridge';
import { useGameStore } from '../../store/gameStore';
import { Icon } from '../components/Icon';

/** Shown on the street: walking (first or third person) or driving, the controls and a way back. */
export function WalkHud() {
  const walking = useGameStore((s) => s.walking);
  const street = useGameStore((s) => s.street);
  if (!walking) return null;
  const driving = street?.mode === 'drive';
  const third = !!street?.thirdPerson;
  return (
    <div className="walk-hud panel" data-testid="walk-hud">
      <Icon name={driving ? 'car' : 'walk'} size={16} />
      {driving ? (
        <>
          <span className="speedo" data-testid="speedo">
            {street?.kmh ?? 0} <small>km/sa</small>
          </span>
          <span>
            <kbd>W</kbd>/<kbd>S</kbd> gaz-fren · <kbd>A</kbd>/<kbd>D</kbd> direksiyon · <kbd>Boşluk</kbd> el freni · <kbd>F</kbd> in
          </span>
        </>
      ) : (
        <span>
          <kbd>W</kbd>
          <kbd>A</kbd>
          <kbd>S</kbd>
          <kbd>D</kbd> yürü · <kbd>Shift</kbd> koş · fareyle bak (ya da <kbd>Q</kbd>/<kbd>E</kbd>) · <kbd>V</kbd> {third ? 'göz' : 'arkadan'} · <kbd>F</kbd> arabaya bin
        </span>
      )}
      {!driving && (
        <button className={`btn ${third ? 'active' : ''}`} onClick={() => getGame()?.setThirdPerson(!third)} title="Birinci / üçüncü şahıs (V)" data-testid="walk-third">
          {third ? '1. şahıs' : '3. şahıs'}
        </button>
      )}
      <button className="btn" onClick={() => getGame()?.toggleDrive()} title="Arabaya bin / in (F)" data-testid="walk-drive">
        <Icon name="car" size={14} /> {driving ? 'Arabadan in' : 'Arabaya bin'}
      </button>
      <button className="btn" onClick={() => getGame()?.stopWalk()} data-testid="walk-exit">
        Şehre dön
      </button>
    </div>
  );
}

/** Photo mode: the interface is hidden but this bar; light, lens and exposure; save a picture. */
export function PhotoBar() {
  const photo = useGameStore((s) => s.photo);
  if (!photo) return null;
  const g = () => getGame();
  return (
    <div className="walk-hud panel photo-bar" data-testid="photo-bar">
      <Icon name="camera" size={16} />
      <label title="Işık: günün saati (yalnız görüntü; oyun saati değişmez)">
        Saat {photo.hour === null ? 'gerçek' : `${String(Math.floor(photo.hour)).padStart(2, '0')}:${String(Math.round((photo.hour % 1) * 60)).padStart(2, '0')}`}
        <input type="range" min={0} max={24} step={0.25} value={photo.hour ?? 12} onChange={(e) => g()?.setPhoto({ hour: Number(e.target.value) % 24 })} data-testid="photo-hour" />
      </label>
      {photo.hour !== null && (
        <button className="btn small" onClick={() => g()?.setPhoto({ hour: null })}>
          Gerçek saat
        </button>
      )}
      <label title="Görüş açısı: dar açı yakınlaştırır, geniş açı ferahlatır">
        Lens {Math.round(photo.fov)}°
        <input type="range" min={15} max={90} step={1} value={photo.fov} onChange={(e) => g()?.setPhoto({ fov: Number(e.target.value) })} data-testid="photo-fov" />
      </label>
      <label title="Pozlama">
        Pozlama {photo.exposure.toFixed(2)}
        <input type="range" min={0.4} max={1.8} step={0.05} value={photo.exposure} onChange={(e) => g()?.setPhoto({ exposure: Number(e.target.value) })} data-testid="photo-exposure" />
      </label>
      <button className="btn primary" onClick={() => g()?.takePhoto()} title="Görüntüyü PNG olarak kaydet" data-testid="photo-take">
        <Icon name="camera" size={14} /> Fotoğraf çek
      </button>
      <button className="btn" onClick={() => g()?.setPhotoMode(false)} title="Fotoğraf modundan çık (Esc)" data-testid="photo-exit">
        Çık
      </button>
    </div>
  );
}
