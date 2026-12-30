import { useState } from 'react';
import type { FeedPost, PostKind } from '../../game/systems/CitizenFeed';
import { getGame } from '../../store/gameBridge';
import { useGameStore } from '../../store/gameStore';
import { formatGameDate } from '../../utils/format';
import { Icon } from '../components/Icon';
import { tr } from '../../i18n';

const KIND_LABEL: Record<PostKind, string> = { complaint: tr('Şikâyet'), request: tr('İstek'), praise: tr('Teşekkür'), news: tr('Haber') };
const FILTERS: { id: PostKind | 'all'; name: string }[] = [
  { id: 'all', name: tr('Hepsi') },
  { id: 'complaint', name: tr('Şikâyet') },
  { id: 'request', name: tr('İstek') },
  { id: 'praise', name: tr('Teşekkür') },
  { id: 'news', name: tr('Haber') },
];

const initials = (name: string) =>
  name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2);

function Post({ p }: { p: FeedPost }) {
  const when = formatGameDate(p.minute);
  return (
    <li className={`feed-post kind-${p.kind}`} data-testid="feed-post" data-topic={p.topic}>
      <div className="feed-avatar" style={{ background: p.color }} aria-hidden>
        {initials(p.author)}
      </div>
      <div className="feed-body">
        <div className="feed-head">
          <span className="feed-author">{p.author}</span>
          <span className="feed-handle">{p.handle}</span>
          <span className="feed-time">· {when.date} {when.time}</span>
        </div>
        <p className="feed-text">{p.text}</p>
        <div className="feed-foot">
          <span className={`feed-kind kind-${p.kind}`}>{KIND_LABEL[p.kind]}</span>
          {p.affected && <span className="feed-affected" title={tr('Şehrin gerçek verisi')}>{p.affected}</span>}
          {p.focus && (
            <button className="feed-show" onClick={() => getGame()?.focusPoint(p.focus!.x, p.focus!.z)} data-testid="feed-show">
              <Icon name="search" size={12} />{tr(' Göster')}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/** Kent Sesi: what citizens say about the city — written from the city's real state. */
export function FeedPanel() {
  const open = useGameStore((s) => s.popup === 'feed');
  const posts = useGameStore((s) => s.feed);
  const set = useGameStore((s) => s.set);
  const [filter, setFilter] = useState<PostKind | 'all'>('all');
  if (!open) return null;
  const shown = filter === 'all' ? posts : posts.filter((p) => p.kind === filter);
  return (
    <div className="panel popover feed-panel" data-testid="feed-panel">
      <div className="panel-header">
        <h3>
          <Icon name="chat" size={16} />{tr(' Kent Sesi')}
        </h3>
        <span className="muted small">{posts.length}{tr(' gönderi')}</span>
        <button className="icon-btn small" onClick={() => set({ popup: null })} title={tr('Kapat')}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="mode-group row feed-filters" role="tablist">
        {FILTERS.map((f) => (
          <button key={f.id} role="tab" aria-selected={filter === f.id} className={`mode-btn ${filter === f.id ? 'active' : ''}`} onClick={() => setFilter(f.id)} data-testid={`feed-filter-${f.id}`}>
            {f.name}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="hint" data-testid="feed-empty">
          {posts.length === 0 ? tr('Henüz kimse bir şey yazmadı. Vatandaşlar elektrik, su, trafik, iş ve hizmetler hakkında yazdıklarını burada paylaşır.') : tr('Bu türde gönderi yok.')}
        </p>
      ) : (
        <ul className="feed-list">
          {shown.map((p) => (
            <Post key={p.id} p={p} />
          ))}
        </ul>
      )}
    </div>
  );
}
