import type { OptionKey, OptionView } from '@nordlicht/shared';

export interface OptionListProps {
  options: OptionView[];
  /** id der Überschrift, die die Liste beschriftet */
  labelledBy: string;
  /** null: nur ansehen (intro), sonst canPick */
  allowed: OptionKey[] | null;
  selected?: OptionKey | null;
  /** abgegebene Stimme, bekommt einen Haken */
  voted?: OptionKey | null;
  onSelect?: (key: OptionKey) => void;
}

function Check() {
  return (
    <svg className="vt-haken" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Optionen als große Tippflächen mit Buchstabe und Text */
export function OptionList({ options, labelledBy, allowed, selected = null, voted = null, onSelect }: OptionListProps) {
  if (!allowed) {
    return (
      <ul className="opts in vt-opts vt-opts-vorschau" aria-labelledby={labelledBy}>
        {options.map((o) => (
          <li key={o.key} className="opt">
            <span className="ltr" aria-hidden="true">{o.key}</span>
            <span className="opt-text">
              <span className="sr-only">{o.key}: </span>
              {o.label}
              {o.description && <span className="vt-opt-beschreibung">{o.description}</span>}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="opts in vt-opts" role="group" aria-labelledby={labelledBy}>
      {options.map((o) => {
        const canPick = allowed.includes(o.key);
        const isSel = canPick && selected === o.key;
        const isVoted = voted === o.key;
        return (
          <button
            key={o.key}
            type="button"
            className={`opt${isSel ? ' sel' : ''}${canPick ? '' : ' aus'}`}
            aria-pressed={isSel}
            disabled={!canPick}
            onClick={() => onSelect?.(o.key)}
          >
            <span className="ltr" aria-hidden="true">{o.key}</span>
            <span className="opt-text">
              <span className="sr-only">{o.key}: </span>
              {o.label}
              {o.description && <span className="vt-opt-beschreibung">{o.description}</span>}
              {!canPick && <span className="sr-only"> (nicht in der Stichwahl)</span>}
              {isVoted && <span className="sr-only"> (deine abgegebene Stimme)</span>}
            </span>
            {isVoted && <Check />}
          </button>
        );
      })}
    </div>
  );
}

export { Check };
