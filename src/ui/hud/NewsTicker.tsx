import { useEffect, useMemo, useRef, useState } from 'react';
import { cityNews } from '../../game/systems/News';
import { useGameStore } from '../../store/gameStore';
import { tr } from '../../i18n';

/** A headline without its numbers: what it is about. */
const topicOf = (t: string) => t.replace(/[\d.,%₺+-]+/g, '#');

/** How long the strip takes to slide out from under the top bar, or back. */
const SLIDE_MS = 380;

/**
 * Headlines of what changed in the city over the last day (from its recorded
 * statistics). Hidden until there is news: a new headline slides the strip
 * down from under the top bar, scrolls across once, and the strip slides back
 * up out of sight.
 */
export function NewsTicker() {
  const history = useGameStore((s) => s.history);
  const items = useMemo(() => cityNews(history), [history]);
  // Topics already shown today (a headline whose numbers changed is not news again until tomorrow).
  const seen = useRef(new Set<string>());
  const day = useRef(-1);
  const today = history.length ? Math.floor(history[history.length - 1].t / 1440) : 0;
  const [text, setText] = useState<string | null>(null);
  const [phase, setPhase] = useState<'open' | 'closing'>('open');

  useEffect(() => {
    if (text) return; // one at a time: the next ones wait until this has gone
    if (today !== day.current) {
      day.current = today;
      seen.current.clear();
    }
    const fresh = items.filter((t) => !seen.current.has(topicOf(t)));
    if (fresh.length === 0) return;
    for (const t of fresh) seen.current.add(topicOf(t));
    setPhase('open');
    setText(fresh.join('   •   '));
  }, [items, text, today]);

  // About 9 characters a second, whatever the length; then up and away.
  const seconds = text ? Math.max(10, text.length / 9) : 0;
  useEffect(() => {
    if (!text) return;
    if (phase === 'open') {
      const t = window.setTimeout(() => setPhase('closing'), SLIDE_MS + seconds * 1000);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => setText(null), SLIDE_MS);
    return () => window.clearTimeout(t);
  }, [text, phase, seconds]);

  if (!text) return null;
  return (
    <div className="news-drop" aria-live="polite">
      <div className={`news-ticker panel ${phase}`} role="marquee" aria-label={tr('Şehir haberleri')} data-testid="news-ticker">
        <span className="news-label">{tr('HABER')}</span>
        <div className="news-track">
          <span key={text} className="news-text" style={{ animationDuration: `${seconds}s`, animationDelay: `${SLIDE_MS}ms` }}>
            {text}
          </span>
        </div>
      </div>
    </div>
  );
}
