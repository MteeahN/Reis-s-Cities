import { LANG, LANGUAGES } from '../../i18n';
import { changeLanguage } from '../../store/saveManager';

/** Turkish / English: each language in its own name, so it can be found from the other one. */
export function LanguagePicker() {
  return (
    <div className="segmented lang-picker" role="group" aria-label="Dil / Language" data-testid="language">
      {LANGUAGES.map((l) => (
        <button key={l.id} type="button" lang={l.id} aria-pressed={l.id === LANG} className={l.id === LANG ? 'active' : ''} onClick={() => void changeLanguage(l.id)} data-testid={`lang-${l.id}`}>
          {l.name}
        </button>
      ))}
    </div>
  );
}
