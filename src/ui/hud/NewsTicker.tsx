import { useMemo } from 'react';
import { cityNews } from '../../game/systems/News';
import { useGameStore } from '../../store/gameStore';

/** Scrolling headlines of what changed in the city over the last day (from its recorded statistics). */
export function NewsTicker() {
  const history = useGameStore((s) => s.history);
  const items = useMemo(() => cityNews(history), [history]);
  if (items.length === 0) return null;
  const text = items.join('   •   ');
  // About 9 characters a second, whatever the length.
  const seconds = Math.max(18, text.length / 9);
  return (
    <div className="news-ticker panel" role="marquee" aria-label="Şehir haberleri" data-testid="news-ticker">
      <span className="news-label">HABER</span>
      <div className="news-track">
        <span key={text} className="news-text" style={{ animationDuration: `${seconds}s` }}>
          {text}
        </span>
      </div>
    </div>
  );
}
