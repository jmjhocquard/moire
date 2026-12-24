import { Switch } from '@base-ui/react/switch';
import { Toggle } from '@base-ui/react/toggle';
import { Dices, Move } from 'lucide-react';
import { useMemo } from 'react';
import {
  BLENDS,
  type Composition,
  FORM_RANGES,
  FORMS,
  MAX_SEED,
  PATTERNS,
  PLATE_RANGES,
  type PlateId,
  TONES,
} from '../engine/composition';
import { fringeSpacing } from '../engine/measure';
import { applyPalette, PALETTES } from '../engine/variation';
import type { Target } from './Artwork';
import { Choice } from './Choice';
import {
  BLEND_NAMES,
  FORM_DEFAULTS,
  FORM_FIELDS,
  FORM_NAMES,
  PATTERN_NAMES,
  plateFields,
  TONE_NAMES,
  usesSeed,
} from './copy';
import { Ink, Inks, usedColors } from './Inks';
import { NumberInput } from './NumberInput';
import { Glyph } from './Picture';
import { Row } from './Row';
import type { Studio } from './useStudio';

export interface SectionProps {
  studio: Studio;
  target: Target;
  onTarget(target: Target): void;
}

const FORM_OPTIONS = FORMS.map((value) => ({
  value,
  label: FORM_NAMES[value],
  picture: <Glyph name={value} />,
}));
const PATTERN_OPTIONS = PATTERNS.map((value) => ({
  value,
  label: PATTERN_NAMES[value],
  picture: <Glyph name={value} />,
}));
const BLEND_OPTIONS = BLENDS.map((value) => ({ value, label: BLEND_NAMES[value] }));
const TONE_OPTIONS = TONES.map((value) => ({ value, label: TONE_NAMES[value] }));

interface PositionProps {
  subject: string;
  x: number;
  y: number;
  active: boolean;
  onActivate(): void;
  onChange(change: { x?: number; y?: number }): void;
}

/** Where the center sits, and whether dragging the artwork moves it. */
function Position({ subject, x, y, active, onActivate, onChange }: PositionProps) {
  const range = { min: -700, max: 700, step: 1 };
  return (
    <div className="row position">
      <span className="row-label" aria-hidden="true">
        Position
      </span>
      <Toggle
        className="grab"
        pressed={active}
        onPressedChange={onActivate}
        aria-label={`Drag the artwork to move ${subject.toLowerCase()}`}
      >
        <Move aria-hidden="true" />
        Drag
      </Toggle>
      <span className="reading" data-axis="x">
        <NumberInput
          label={`${subject} position across`}
          value={x}
          {...range}
          onCommit={(next) => onChange({ x: next })}
        />
      </span>
      <span className="reading" data-axis="y">
        <NumberInput
          label={`${subject} position down`}
          value={y}
          {...range}
          onCommit={(next) => onChange({ y: next })}
        />
      </span>
    </div>
  );
}

export function FormSection({ studio, target, onTarget }: SectionProps) {
  const { composition, base, editForm, setKind, setSeed } = studio;
  const { form, seed } = composition;
  const ranges = FORM_RANGES[form.kind];
  const origins =
    base.form.kind === form.kind ? base.form : { ...form, ...FORM_DEFAULTS[form.kind] };
  return (
    <section className="section" aria-label="Form">
      <h3>Form</h3>
      <Choice
        label="Form"
        value={form.kind}
        options={FORM_OPTIONS}
        onChange={(kind) => {
          setKind(kind, FORM_DEFAULTS[kind]);
          onTarget(kind === 'flat' ? 'b' : 'form');
        }}
      />
      <div className="rows">
        {form.kind === 'flat' && (
          <p className="hint">Nothing bends. Only the difference between the two plates shows.</p>
        )}
        {FORM_FIELDS[form.kind].map(({ key, label, unit }) => (
          <Row
            key={key}
            subject="Form"
            label={label}
            unit={unit}
            value={form[key]}
            origin={origins[key]}
            range={ranges[key]}
            onChange={(value) => editForm({ [key]: value })}
          />
        ))}
        {usesSeed(form) && (
          <div className="row position">
            <span className="row-label" aria-hidden="true">
              Layout
            </span>
            <button
              type="button"
              className="grab"
              onClick={() => setSeed(Math.floor(Math.random() * (MAX_SEED + 1)))}
            >
              <Dices aria-hidden="true" />
              Rearrange
            </button>
            <span className="reading wide">
              <NumberInput
                label="Layout seed"
                value={seed}
                min={0}
                max={MAX_SEED}
                step={1}
                onCommit={setSeed}
              />
            </span>
          </div>
        )}
        {form.kind !== 'flat' && (
          <Position
            subject="Form"
            x={form.x}
            y={form.y}
            active={target === 'form'}
            onActivate={() => onTarget('form')}
            onChange={editForm}
          />
        )}
      </div>
    </section>
  );
}

function FringeReading({ composition }: { composition: Composition }) {
  const spacing = useMemo(() => fringeSpacing(composition), [composition]);
  if (!composition.a.on || !composition.b.on) return null;
  return (
    <p className="hint" data-testid="fringes">
      {spacing === null
        ? 'The plates run in step, so there are no fringes.'
        : `Fringes about ${Math.round(spacing)} units apart.`}
    </p>
  );
}

interface PlateSectionProps extends SectionProps {
  id: PlateId;
  onPlate(id: PlateId): void;
  /** Colors have their own tab on small screens. */
  withColor: boolean;
}

export function PlateSection(props: PlateSectionProps) {
  const { studio, id, onPlate, target, onTarget, withColor } = props;
  const { composition, base, editPlate } = studio;
  const plate = composition[id];
  const name = `Plate ${id.toUpperCase()}`;
  return (
    <section className="section" aria-label="Plates">
      <div className="plate-head">
        <Choice
          label="Plate to edit"
          value={id}
          options={[
            { value: 'a', label: 'Plate A' },
            { value: 'b', label: 'Plate B' },
          ]}
          onChange={(next: PlateId) => {
            onPlate(next);
            if (target !== 'form') onTarget(next);
          }}
        />
        <Switch.Root
          className="switch"
          checked={plate.on}
          onCheckedChange={(on) => editPlate(id, { on })}
          aria-label={`Print ${name.toLowerCase()}`}
        >
          <span className="switch-word">{plate.on ? 'On' : 'Off'}</span>
          <Switch.Thumb className="switch-thumb" />
        </Switch.Root>
      </div>
      <div className="plate-body" data-off={!plate.on || undefined}>
        <Choice
          label={`${name} pattern`}
          value={plate.pattern}
          options={PATTERN_OPTIONS}
          onChange={(pattern) => editPlate(id, { pattern, on: true })}
        />
        <div className="rows">
          {plateFields(id, plate.pattern).map(({ key, label, unit }) => (
            <Row
              key={key}
              subject={name}
              label={label}
              unit={unit}
              value={plate[key]}
              origin={base[id][key]}
              range={PLATE_RANGES[id][key]}
              onChange={(value) => editPlate(id, { [key]: value })}
            />
          ))}
          <Position
            subject={name}
            x={plate.x}
            y={plate.y}
            active={target === id}
            onActivate={() => onTarget(id)}
            onChange={(change) => editPlate(id, change)}
          />
        </div>
        {withColor && <PlateColor studio={studio} id={id} />}
      </div>
      <FringeReading composition={composition} />
    </section>
  );
}

export function PlateColor({ studio, id }: { studio: Studio; id: PlateId }) {
  const { composition, editPlate } = studio;
  const plate = composition[id];
  const name = `Plate ${id.toUpperCase()}`;
  return (
    <div className="plate-color">
      <div className="ink-line">
        <Inks id={id} composition={composition} onChange={(change) => editPlate(id, change)} />
        {plate.inks.length > 1 && (
          <Choice
            label={`${name} ink order`}
            value={plate.tone}
            options={TONE_OPTIONS}
            onChange={(tone) => editPlate(id, { tone })}
          />
        )}
      </div>
      <Choice
        label={`${name} blending`}
        value={plate.blend}
        options={BLEND_OPTIONS}
        onChange={(blend) => editPlate(id, { blend })}
      />
    </div>
  );
}

export function ColorSection({ studio, children }: { studio: Studio; children?: React.ReactNode }) {
  const { composition, edit } = studio;
  return (
    <section className="section" aria-label="Color">
      <h3>Color</h3>
      <div className="palettes">
        <Ink
          subject="Background"
          value={composition.ground}
          used={usedColors(composition)}
          onChange={(ground) => edit('ground', (current) => ({ ...current, ground }))}
        />
        <div className="palette-list">
          {PALETTES.map((palette) => (
            <button
              type="button"
              key={palette.ground}
              className="palette"
              aria-label={`Use the ${palette.name} palette`}
              title={palette.name}
              style={{ backgroundColor: palette.ground }}
              onClick={() => edit('palette', (current) => applyPalette(current, palette))}
            >
              {palette.inks.map((ink) => (
                <span key={ink} style={{ backgroundColor: ink }} />
              ))}
            </button>
          ))}
        </div>
      </div>
      {children}
    </section>
  );
}
