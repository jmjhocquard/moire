import { Slider } from '@base-ui/react/slider';
import type { CSSProperties } from 'react';
import { type LayerId, RANGES, type Settings } from '../engine/settings';
import type { PARAMETERS } from './copy';
import { NumberInput } from './NumberInput';

interface VernierProps {
  parameter: (typeof PARAMETERS)[number];
  settings: Settings;
  /** On narrow screens only the active parameter is shown. */
  active: boolean;
  onChange(layer: LayerId, value: number): void;
}

/**
 * One scale shared by both layers: A rides above the rule, B below it. The bar between them is the
 * difference, which is what makes the fringes.
 */
export function Vernier({ parameter, settings, active, onChange }: VernierProps) {
  const { key, label, unit, step, largeStep } = parameter;
  const { min, max } = RANGES[key];
  const position = (value: number) => ((value - min) / (max - min)) * 100;

  // Rings look the same at every angle, so turning them would do nothing.
  const inert = (id: LayerId) => key === 'rotation' && settings[id].family === 'rings';
  const comparable = settings.a.visible && settings.b.visible && !inert('a') && !inert('b');
  const from = position(settings.a[key]);
  const to = position(settings.b[key]);

  const slider = (id: LayerId) =>
    inert(id) ? (
      <p className="scale-note">
        {(id === 'a' || !inert('a')) && 'Rings look the same at any angle.'}
      </p>
    ) : (
      <Slider.Root
        className="scale"
        data-layer={id}
        data-ghost={!settings[id].visible || undefined}
        value={settings[id][key]}
        min={min}
        max={max}
        step={step}
        largeStep={largeStep}
        onValueChange={(value) => onChange(id, value)}
      >
        <Slider.Control className="scale-control">
          <Slider.Track className="scale-track">
            <Slider.Thumb
              className="thumb"
              aria-label={`Layer ${id.toUpperCase()} ${label.toLowerCase()}, ${unit}`}
            />
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
    );

  const number = (id: LayerId) => (
    <div className="reading" data-layer={id}>
      {!inert(id) && (
        <NumberInput
          label={`Layer ${id.toUpperCase()} ${label.toLowerCase()} value, ${unit}`}
          value={settings[id][key]}
          min={min}
          max={max}
          step={step}
          largeStep={largeStep}
          onCommit={(value) => onChange(id, value)}
        />
      )}
    </div>
  );

  return (
    <fieldset className="vernier" data-parameter={key} data-active={active || undefined}>
      <legend className="visually-hidden">{label}</legend>
      <span className="vernier-label" aria-hidden="true">
        {label}
      </span>
      <div className="vernier-scale">
        {slider('a')}
        <div className="rule" aria-hidden="true">
          {comparable && (
            <span
              className="difference"
              style={
                {
                  left: `${Math.min(from, to)}%`,
                  width: `${Math.abs(to - from)}%`,
                } as CSSProperties
              }
            />
          )}
        </div>
        {slider('b')}
      </div>
      <div className="readings">
        {number('a')}
        {number('b')}
      </div>
    </fieldset>
  );
}
