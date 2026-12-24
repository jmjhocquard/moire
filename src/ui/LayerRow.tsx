import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import type { Family, Layer, LayerId } from '../engine/settings';
import { ColorPicker } from './ColorPicker';

const FAMILIES: readonly { value: Family; label: string }[] = [
  { value: 'lines', label: 'Lines' },
  { value: 'rings', label: 'Rings' },
  { value: 'dots', label: 'Dots' },
];

interface LayerRowProps {
  id: LayerId;
  layer: Layer;
  onChange(change: Partial<Layer>): void;
}

export function LayerRow({ id, layer, onChange }: LayerRowProps) {
  const name = `Layer ${id.toUpperCase()}`;
  return (
    <fieldset className="layer" data-layer={id}>
      <legend className="visually-hidden">{name}</legend>
      <span className="layer-letter" aria-hidden="true">
        {id.toUpperCase()}
      </span>
      <RadioGroup
        className="families"
        aria-label={`${name} pattern`}
        value={layer.family}
        onValueChange={(family) => onChange({ family: family as Family })}
      >
        {FAMILIES.map(({ value, label }) => (
          <Radio.Root key={value} value={value} className="family">
            {label}
          </Radio.Root>
        ))}
      </RadioGroup>
      <ColorPicker subject={name} value={layer.color} onChange={(color) => onChange({ color })} />
      <button
        type="button"
        className="text-button"
        aria-label={`${layer.visible ? 'Hide' : 'Show'} layer ${id.toUpperCase()}`}
        onClick={() => onChange({ visible: !layer.visible })}
      >
        {layer.visible ? 'Hide' : 'Show'}
      </button>
    </fieldset>
  );
}
