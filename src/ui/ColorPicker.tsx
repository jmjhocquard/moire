import { Popover } from '@base-ui/react/popover';
import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { colorName, SWATCHES } from './copy';

interface ColorPickerProps {
  /** What the color applies to, for example "Layer A" or "Background". */
  subject: string;
  value: string;
  onChange(color: string): void;
}

export function ColorPicker({ subject, value, onChange }: ColorPickerProps) {
  return (
    <Popover.Root>
      <Popover.Trigger
        className="swatch"
        aria-label={`${subject} color, ${colorName(value)}`}
        style={{ backgroundColor: value }}
      />
      <Popover.Portal>
        <Popover.Positioner className="positioner" side="bottom" align="end" sideOffset={4}>
          <Popover.Popup className="popup">
            <Popover.Title className="popup-title">{subject} color</Popover.Title>
            <RadioGroup
              className="swatches"
              aria-label={`${subject} color`}
              value={value}
              onValueChange={(next) => onChange(next as string)}
            >
              {SWATCHES.map((swatch) => (
                <Radio.Root key={swatch.value} value={swatch.value} className="swatch-option">
                  <span className="swatch" style={{ backgroundColor: swatch.value }} />
                  {swatch.name}
                </Radio.Root>
              ))}
            </RadioGroup>
            <label className="custom-color">
              <input
                type="color"
                value={value}
                onChange={(event) => onChange(event.target.value)}
              />
              Custom
            </label>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
