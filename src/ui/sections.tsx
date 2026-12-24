import { Switch } from '@base-ui/react/switch';
import { Toggle } from '@base-ui/react/toggle';
import { Dices, Move } from 'lucide-react';
import { useMemo, useRef } from 'react';
import {
  BLENDS,
  type Composition,
  FORM_RANGES,
  FORMS,
  MAX_SEED,
  PATTERNS,
  PLATE_IDS,
  type PlateId,
  POSITION,
  plateRange,
  TONES,
} from '../engine/composition';
import {
  chooseForm,
  choosePattern,
  FORM_DEFAULTS,
  formKeys,
  plateKeys,
  usesSeed,
} from '../engine/controls';
import { fringeSpacing } from '../engine/measure';
import { applyPalette, PALETTES } from '../engine/variation';
import { Choice } from './Choice';
import {
  BLEND_NAMES,
  FORM_NAMES,
  formFields,
  PATTERN_NAMES,
  plateFields,
  TONE_NAMES,
} from './copy';
import type { Target } from './drag';
import { Ink, Inks, usedColors } from './Inks';
import { NumberInput } from './NumberInput';
import { Glyph } from './Picture';
import { Row } from './Row';
import type { Studio } from './useStudio';

export interface SectionProps {
  studio: Studio;
  /** What a drag on the artwork moves now. */
  target: Target | null;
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

/** What is being set, what it is set to, and what it does. */
function Heading({ name, chosen, hint }: { name: string; chosen: string; hint: string }) {
  return (
    <div className="section-head">
      <h3>
        {name} <span>{chosen}</span>
      </h3>
      <p className="quiet">{hint}</p>
    </div>
  );
}

/** Where the center sits, and whether dragging the artwork moves it. */
function Position({ subject, x, y, active, onActivate, onChange }: PositionProps) {
  return (
    <div className="row position">
      <span className="row-label" aria-hidden="true">
        Position
      </span>
      <Toggle
        className="grab"
        pressed={active}
        onPressedChange={onActivate}
        aria-label={`Drag the artwork to move ${subject === 'Form' ? 'the form' : subject}`}
      >
        <Move aria-hidden="true" />
        Drag
      </Toggle>
      <span className="reading" data-axis="x">
        <NumberInput
          label={`${subject} position across`}
          value={x}
          {...POSITION}
          onCommit={(next) => onChange({ x: next })}
        />
      </span>
      <span className="reading" data-axis="y">
        <NumberInput
          label={`${subject} position down`}
          value={y}
          {...POSITION}
          onCommit={(next) => onChange({ y: next })}
        />
      </span>
    </div>
  );
}

export function FormSection({ studio, target, onTarget }: SectionProps) {
  const { composition, base, edit, editForm, setSeed } = studio;
  const { form, seed } = composition;
  const ranges = FORM_RANGES[form.kind];
  const origins =
    base.form.kind === form.kind ? base.form : { ...form, ...FORM_DEFAULTS[form.kind] };
  return (
    <section className="section" aria-label="Form">
      <Heading
        name="Form"
        chosen={FORM_NAMES[form.kind]}
        hint="the surface that bends the plates"
      />
      <Choice
        label="Form"
        value={form.kind}
        options={FORM_OPTIONS}
        onChange={(kind) => {
          edit('kind', (current) => chooseForm(current, kind));
          onTarget('form');
        }}
      />
      <div className="rows">
        {form.kind === 'flat' && (
          <p className="hint">
            {composition.a.on && composition.b.on
              ? 'Nothing bends. Only the difference between the two plates shows.'
              : 'Nothing bends. Print both plates to see them interfere.'}
          </p>
        )}
        {formFields(composition).map(({ key, label, unit }) => (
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
        {usesSeed(composition) && (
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
        {formKeys(composition).includes('x') && (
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
  const { composition, base, edit, editPlate } = studio;
  const plate = composition[id];
  const name = `Plate ${id.toUpperCase()}`;
  const power = useRef<HTMLElement>(null);
  const tab = (value: PlateId) => {
    const label = `Plate ${value.toUpperCase()}`;
    return { value, label: composition[value].on ? label : `${label}, off` };
  };
  return (
    <section className="section" aria-label="Plates">
      <div className="plate-head">
        <Choice
          label="Plate to edit"
          value={id}
          options={PLATE_IDS.map(tab)}
          onChange={(next: PlateId) => {
            onPlate(next);
            if (target !== 'form') onTarget(next);
          }}
        />
        <Switch.Root
          ref={power}
          className="switch"
          checked={plate.on}
          onCheckedChange={(on) => editPlate(id, { on })}
          aria-label={`Print ${name}`}
        >
          <span className="switch-word">{plate.on ? 'On' : 'Off'}</span>
          <Switch.Thumb className="switch-thumb" />
        </Switch.Root>
      </div>
      {plate.on ? (
        <>
          <Heading
            name="Pattern"
            chosen={PATTERN_NAMES[plate.pattern]}
            hint={id === 'a' ? 'printed first, under plate B' : 'measured against plate A'}
          />
          <Choice
            label={`${name} pattern`}
            value={plate.pattern}
            options={PATTERN_OPTIONS}
            onChange={(pattern) =>
              edit(`${id} pattern`, (current) => choosePattern(current, id, pattern))
            }
          />
          <div className="rows">
            {plateFields(id, composition).map(({ key, label, unit }) => (
              <Row
                key={key}
                subject={name}
                label={label}
                unit={unit}
                value={plate[key]}
                origin={base[id][key]}
                range={plateRange(id, plate, key)}
                onChange={(value) => editPlate(id, { [key]: value })}
              />
            ))}
            {plateKeys(id, composition).includes('x') && (
              <Position
                subject={name}
                x={plate.x}
                y={plate.y}
                active={target === id}
                onActivate={() => onTarget(id)}
                onChange={(change) => editPlate(id, change)}
              />
            )}
          </div>
          {withColor && <PlateColor studio={studio} id={id} />}
          <FringeReading composition={composition} />
        </>
      ) : (
        <div className="plate-off">
          <p>
            {id === 'a'
              ? 'Plate A is off. Its spacing and angle still set those of the other plates.'
              : `Plate ${id.toUpperCase()} is off. Print it over plate A to see them interfere.`}
          </p>
          <button
            type="button"
            className="button"
            onClick={() => {
              editPlate(id, { on: true });
              // This button is about to disappear. The switch does the same and stays.
              power.current?.focus();
            }}
          >
            Turn on plate {id.toUpperCase()}
          </button>
        </div>
      )}
    </section>
  );
}

export function PlateColor({ studio, id }: { studio: Studio; id: PlateId }) {
  const { composition, editPlate } = studio;
  const plate = composition[id];
  const name = `Plate ${id.toUpperCase()}`;
  return (
    <div className="plate-color">
      <div className="color-row">
        <span aria-hidden="true">Inks</span>
        <Inks id={id} composition={composition} onChange={(change) => editPlate(id, change)} />
      </div>
      {plate.inks.length > 1 && (
        <div className="color-row">
          <span aria-hidden="true">Ink order</span>
          <Choice
            label={`${name} ink order`}
            value={plate.tone}
            options={TONE_OPTIONS}
            onChange={(tone) => editPlate(id, { tone })}
          />
        </div>
      )}
      <div className="color-row">
        <span aria-hidden="true">Blending</span>
        <Choice
          label={`${name} blending`}
          value={plate.blend}
          options={BLEND_OPTIONS}
          onChange={(blend) => editPlate(id, { blend })}
        />
      </div>
    </div>
  );
}

export function ColorSection({ studio, children }: { studio: Studio; children?: React.ReactNode }) {
  const { composition, edit } = studio;
  const colors = usedColors(composition);
  return (
    <section className="section" aria-label="Color">
      <div className="section-head centered">
        <h3>Color</h3>
        <div className="background">
          <span aria-hidden="true">Background</span>
          <Ink
            subject="Background"
            value={composition.ground}
            used={colors}
            onChange={(ground) => edit('ground', (current) => ({ ...current, ground }))}
          />
        </div>
      </div>
      <div className="palettes">
        {PALETTES.map((palette) => {
          const own = [palette.ground, ...palette.inks];
          const isCurrent =
            palette.ground === composition.ground && colors.every((color) => own.includes(color));
          return (
            <button
              type="button"
              key={palette.ground}
              className="palette"
              aria-label={`Use the ${palette.name} palette`}
              aria-pressed={isCurrent}
              title={palette.name}
              style={{ backgroundColor: palette.ground }}
              onClick={() => edit('palette', (current) => applyPalette(current, palette))}
            >
              {palette.inks.map((ink) => (
                <span key={ink} style={{ backgroundColor: ink }} />
              ))}
            </button>
          );
        })}
      </div>
      {children}
    </section>
  );
}
