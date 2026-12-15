import { useId, useState } from 'react';
import { ConfirmRow } from './ConfirmRow';
import { downloadCsv, groupParticipants, joinTime, personCount, type Participant } from './namen';
import { groupName } from './text';

export interface NamenslisteProps {
  participants: Participant[];
  /** Code des laufenden Durchgangs: seine Namen stehen oben */
  currentCode: string;
  /** Rückfrage "Namensliste leeren" ist offen */
  clearOpen: boolean;
  onAskClear: () => void;
  onCancelClear: () => void;
  onClear: () => void;
  /** Knöpfe gesperrt (Aktion läuft oder keine Verbindung) */
  locked: boolean;
  /** Nur für die Vorschau: Liste beim Start aufgeklappt */
  initialOpen?: boolean;
  /** Rollengruppe (0 bis 2) je Spielernummer im laufenden Durchgang; steht dezent vor dem Namen */
  groupOf?: ReadonlyMap<number, number>;
}

/** Aufklappbare Namensliste aller Durchgänge mit CSV-Download und "Namensliste leeren" */
export function Namensliste({
  participants,
  currentCode,
  clearOpen,
  onAskClear,
  onCancelClear,
  onClear,
  locked,
  initialOpen = false,
  groupOf,
}: NamenslisteProps) {
  const [open, setOpen] = useState(initialOpen);
  const listId = useId();
  const groups = groupParticipants(participants, currentCode);
  const empty = participants.length === 0;
  // Leeren entfernt nur Namen früherer Durchgänge; gibt es keine, ist nichts zu tun
  const hasArchive = groups.some((g) => !g.current);

  return (
    <div className="ctl-namen">
      <div className="ctl-namen-kopf">
        <button
          type="button"
          className="btn text ctl-namen-schalter"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? 'Namen ausblenden' : 'Namen anzeigen'}
        </button>
        {!empty && (
          <span className="ctl-notiz">
            {participants.length} {participants.length === 1 ? 'Name' : 'Namen'} aus {groups.length}{' '}
            {groups.length === 1 ? 'Durchgang' : 'Durchgängen'}
          </span>
        )}
      </div>

      <div id={listId} hidden={!open}>
        {empty ? (
          <p className="ctl-notiz ctl-namen-leer">Noch niemand ist beigetreten. Die Namen erscheinen hier, sobald sich jemand anmeldet.</p>
        ) : (
          <div className="ctl-namen-box" tabIndex={0} role="region" aria-label="Namen aller Durchgänge">
            <table className="ctl-namen-tabelle">
              <thead>
                <tr>
                  <th scope="col" className="ctl-namen-code">
                    Code
                  </th>
                  <th scope="col" className="ctl-namen-nr">
                    Nr.
                  </th>
                  <th scope="col">Vorname</th>
                  <th scope="col" className="ctl-namen-zeit">
                    Beitritt
                  </th>
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g.code} className={g.current ? 'ist-laufend' : undefined}>
                  <tr className="ctl-namen-gruppe">
                    <th colSpan={4} scope="colgroup">
                      <span className="num">{g.code}</span> · {personCount(g.entries.length)}
                      {g.current && ' · läuft gerade'}
                    </th>
                  </tr>
                  {g.entries.map((p, i) => {
                    const gruppe = g.current ? groupOf?.get(p.number) : undefined;
                    return (
                    <tr key={`${p.number}-${i}`}>
                      <td className="ctl-namen-code num">{p.code}</td>
                      <td className="ctl-namen-nr num">{p.number}</td>
                      <td className="ctl-namen-name" title={gruppe === undefined ? p.name : `${p.name}, ${groupName(gruppe)}`}>
                        {gruppe !== undefined && (
                          <span className="ctl-namen-gruppe-marke num" aria-label={`${groupName(gruppe)}:`}>
                            G{gruppe + 1}
                          </span>
                        )}
                        {p.name}
                      </td>
                      <td className="ctl-namen-zeit num">{joinTime(p.joinedAt)}</td>
                    </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </div>

      <div className="ctl-namen-aktionen">
        <button type="button" className="btn ghost ctl-leise" onClick={() => downloadCsv(participants)} disabled={empty}>
          Namen als CSV herunterladen
        </button>
        {!clearOpen && (
          <button type="button" className="btn text ctl-namen-leeren" onClick={onAskClear} disabled={locked || !hasArchive}>
            Namensliste leeren
          </button>
        )}
      </div>
      {clearOpen && (
        <div className="ctl-namen-rueckfrage">
          <ConfirmRow
            question="Alle Namen früherer Durchgänge entfernen?"
            detail="Die Namen des laufenden Durchgangs bleiben."
            confirmLabel="Entfernen"
            tone="gefahr"
            disabled={locked}
            onConfirm={onClear}
            onCancel={onCancelClear}
          />
        </div>
      )}
    </div>
  );
}
