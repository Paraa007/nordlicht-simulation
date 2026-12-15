// Medienbühne der Phase `media`: je Art eine Komponente, groß und allein unter der Kopfzeile.
import type { MediaPlay, MediaView } from '@nordlicht/shared';
import { AnrufBuehne } from './Anruf';
import { TonGesperrt } from './Buehne';
import { EinblendungBuehne } from './Einblendung';
import { TeamsBuehne } from './TeamsNachricht';
import { VideoBuehne } from './Video';
import { ZeitungBuehne } from './Zeitung';

/** month: Monat der Runde in der Geschichte (Zeitungskopf), sonst null */
export function MediaStage({ media, play, month = null }: { media: MediaView; play: MediaPlay; month?: string | null }) {
  return (
    <div className={`md-buehne md-art-${media.kind}`}>
      <MediaInhalt media={media} play={play} month={month} />
      <TonGesperrt />
    </div>
  );
}

function MediaInhalt({ media, play, month }: { media: MediaView; play: MediaPlay; month: string | null }) {
  switch (media.kind) {
    case 'teams':
      return <TeamsBuehne media={media} play={play} />;
    case 'news':
      return <ZeitungBuehne media={media} play={play} month={month} />;
    case 'call':
      return <AnrufBuehne media={media} play={play} />;
    case 'video':
      return <VideoBuehne media={media} play={play} />;
    case 'board':
      return <EinblendungBuehne media={media} play={play} />;
  }
}
