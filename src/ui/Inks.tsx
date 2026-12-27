import { Popover } from '@base-ui/react/popover';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type Composition, MAX_INKS, type Plate, type PlateId } from '../engine/composition';
import { showInks } from '../engine/controls';

interface InkProps {
  /** What the color applies to, for example "Plate A ink 2". */
  subject: string;
  value: string;
  /** Colors already in the artwork, offered for reuse. */
  used: string[];
  onChange(color: string): void;
  onRemove?: (() => void) | undefined;
  /** Writes the code beside the color, which alone could look like an empty box. */
  withCode?: boolean;
}

const HEX = /^#?([0-9a-f]{6})$/i;

export function Ink({ subject, value, used, onChange, onRemove, withCode }: InkProps) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const valid = HEX.test(text.trim());

  return (
    <Popover.Root>
      <Popover.Trigger
        className={withCode ? 'swatch' : 'ink'}
        aria-label={`${subject}, ${value}`}
        style={withCode ? undefined : { backgroundColor: value }}
      >
        {withCode && (
          <>
            <span className="ink" style={{ backgroundColor: value }} />
            {value}
          </>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="positioner"
          align="start"
          sideOffset={8}
          collisionPadding={8}
        >
          <Popover.Popup className="popup ink-popup">
            <Popover.Title className="popup-title">{subject}</Popover.Title>
            <div className="ink-fields">
              <input
                type="color"
                aria-label="Pick a color"
                value={value}
                onChange={(event) => onChange(event.target.value)}
              />
              <input
                type="text"
                className="hex"
                aria-label="Color code"
                aria-invalid={!valid}
                spellCheck={false}
                autoComplete="off"
                maxLength={7}
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  const match = HEX.exec(event.target.value.trim());
                  if (match) onChange(`#${match[1]?.toLowerCase()}`);
                }}
                onBlur={() => setText(value)}
              />
              {onRemove && (
                <Popover.Close
                  className="icon-button"
                  aria-label="Remove this ink"
                  onClick={onRemove}
                >
                  <Trash2 aria-hidden="true" />
                </Popover.Close>
              )}
            </div>
            <fieldset className="used">
              <legend>In this artwork</legend>
              {used.map((color) => (
                <button
                  type="button"
                  key={color}
                  className="ink"
                  aria-label={`Use ${color}`}
                  aria-pressed={color === value}
                  style={{ backgroundColor: color }}
                  onClick={() => onChange(color)}
                />
              ))}
            </fieldset>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export const usedColors = ({ ground, a, b, c }: Composition) => [
  ...new Set([ground, ...a.inks, ...b.inks, ...(c.on ? c.inks : [])]),
];

interface InksProps {
  id: PlateId;
  composition: Composition;
  onChange(change: Partial<Plate>): void;
}

export function Inks({ id, composition, onChange }: InksProps) {
  const { inks } = composition[id];
  const used = usedColors(composition);
  return (
    <div className="inks">
      {inks.map((ink, i) => (
        <Ink
          // biome-ignore lint/suspicious/noArrayIndexKey: an ink is its place in the order.
          key={i}
          subject={`Plate ${id.toUpperCase()} ink ${i + 1}`}
          value={ink}
          used={used}
          onChange={(color) => onChange({ inks: inks.map((old, j) => (j === i ? color : old)) })}
          onRemove={
            inks.length > 1 ? () => onChange({ inks: inks.filter((_, j) => j !== i) }) : undefined
          }
        />
      ))}
      {inks.length < MAX_INKS && (
        <button
          type="button"
          className="ink add"
          aria-label={`Add an ink to plate ${id.toUpperCase()}`}
          onClick={() => {
            const unused = used.find((color) => !inks.includes(color));
            // Every ink has to have a place in the pattern.
            const { count, depth, ...next } = showInks({
              ...composition[id],
              inks: [...inks, unused ?? '#808080'],
            });
            onChange({ inks: next.inks, count, depth });
          }}
        >
          <Plus aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
