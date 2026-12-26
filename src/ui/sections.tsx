import { Switch } from '@base-ui/react/switch';
import { Toggle } from '@base-ui/react/toggle';
import { Dices, Move } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  BLENDS,
  type Composition,
  FINISH_RANGES,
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
  type Hidden,
  hiddenParts,
  plateKeys,
  usesSeed,
} from '../engine/controls';
import { fringeSpacing } from '../engine/measure';
import { trackOf } from '../engine/timeline';
import { applyPalette, PALETTES } from '../engine/variation';
import { Choice } from './Choice';
import {
  BLEND_NAMES,
  FINISH_FIELDS,
  FORM_NAMES,
  formFields,
  PATTERN_NAMES,
  pathName,
  plateFields,
  TONE_NAMES,
} from './copy';
import type { Target } from './drag';
import { Ink, Inks, usedColors } from './Inks';
import { KeyButton } from './KeyButton';
import { NumberInput } from './NumberInput';
import { Glyph } from './Picture';
import { useShown } from './playhead';
import { Row } from './Row';
import type { Selection } from './Timeline';
import type { Studio } from './useStudio';

export interface SectionProps {
  studio: Studio;
  /** What a drag on the artwork moves now. */
  target: Target | null;
  onTarget(target: Target): void;
  /** Called with a new key. Without it the settings show no buttons for keys. */
  onKey?: ((selection: Selection) => void) | undefined;
}

/** A button for each setting that puts a key on the timeline, where there is one. */
function markFor(studio: Studio, onKey: SectionProps['onKey']) {
  return (name: string, ...paths: string[]) =>
    onKey && <KeyButton studio={studio} paths={paths} name={name} onSelect={onKey} />;
}

/** Nothing to reset to while a setting moves, since then its keys hold the values. */
const resets = (studio: Studio, path: string) => !trackOf(studio.composition, path);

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
  mark?: ReactNode;
  subject: string;
  x: number;
  y: number;
  active: boolean;
  onActivate(): void;
  onChange(change: { x?: number; y?: number }): void;
}

interface GalleryProps<T extends string> {
  name: string;
  /** For assistive technology, where the name alone would not be clear. */
  label?: string;
  hint: string;
  value: T;
  options: readonly { value: T; label: string; picture: ReactNode }[];
  across: number;
  onChange(value: T): void;
}

/** Pictures to choose from. The heading names the chosen one, or the one under the pointer. */
function Gallery<T extends string>(props: GalleryProps<T>) {
  const { name, label = name, hint, value, options, across, onChange } = props;
  const [pointed, setPointed] = useState<T | null>(null);
  const shown = pointed ?? value;
  return (
    <>
      <div className="section-head">
        <h3>
          {name}{' '}
          <span data-pointed={shown === value ? undefined : true}>
            {options.find((option) => option.value === shown)?.label}
          </span>
        </h3>
        <p className="quiet">{hint}</p>
      </div>
      <Choice {...{ label, value, options, across, onChange }} onPoint={setPointed} />
    </>
  );
}

/** Where the center sits, and whether dragging the artwork moves it. */
function Position({ subject, x, y, active, onActivate, onChange, mark }: PositionProps) {
  return (
    <div className="row position">
      {mark}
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
        <span>Drag</span>
      </Toggle>
      <span className="reading" data-axis="x">
        <NumberInput
          label={`${subject} position across`}
          value={Math.round(x)}
          {...POSITION}
          onCommit={(next) => onChange({ x: next })}
        />
      </span>
      <span className="reading" data-axis="y">
        <NumberInput
          label={`${subject} position down`}
          value={Math.round(y)}
          {...POSITION}
          onCommit={(next) => onChange({ y: next })}
        />
      </span>
    </div>
  );
}

/** Says when something chosen does not show, and offers the smallest change that lets it. */
function Unseen({ studio, what }: { studio: Studio; what: Hidden['what'] }) {
  const { composition, editWhole } = studio;
  const [found, setFound] = useState<Hidden | null>(null);
  useEffect(() => {
    // Looking for a fix draws the artwork several times, so wait for a pause.
    const timer = setTimeout(
      () => setFound(hiddenParts(composition).find((part) => part.what === what) ?? null),
      300,
    );
    return () => clearTimeout(timer);
  }, [composition, what]);
  if (!found) return null;
  const { fixed } = found;
  return (
    <p className="hint">
      {what === 'form'
        ? 'This form does not show on these plates.'
        : composition[what].pattern === 'contours' && composition.form.kind === 'flat'
          ? 'Contours trace the levels of a form. Choose one that is not flat.'
          : `Plate ${what.toUpperCase()} does not show against what is under it.`}{' '}
      {fixed && (
        <button
          type="button"
          className="link"
          onClick={() => {
            editWhole('show', () => fixed);
            setFound(null);
          }}
        >
          Make it show
        </button>
      )}
    </p>
  );
}

export function FormSection({ studio, target, onTarget, onKey }: SectionProps) {
  const { composition, base, edit, editForm, setSeed } = studio;
  const { form, seed } = useShown(studio);
  const mark = markFor(studio, onKey);
  const ranges = FORM_RANGES[form.kind];
  const origins =
    base.form.kind === form.kind ? base.form : { ...form, ...FORM_DEFAULTS[form.kind] };
  return (
    <section className="section" aria-label="Form">
      <Gallery
        name="Form"
        hint="the surface that bends the plates"
        value={form.kind}
        options={FORM_OPTIONS}
        across={FORM_OPTIONS.length}
        onChange={(kind) => {
          edit('kind', (current) => chooseForm(current, kind));
          onTarget('form');
        }}
      />
      <div className="rows">
        {form.kind === 'flat' && (
          <p className="hint">
            {composition.a.on && (composition.b.on || composition.c.on)
              ? 'Nothing bends. Only the difference between the plates shows.'
              : 'Nothing bends. Print a second plate to see them interfere.'}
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
            onReset={
              form[key] !== origins[key] && resets(studio, `form.${key}`)
                ? () => editForm({ [key]: origins[key] })
                : undefined
            }
            mark={mark(pathName(`form.${key}`, composition), `form.${key}`)}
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
            mark={mark('Form position', 'form.x', 'form.y')}
          />
        )}
        <Unseen studio={studio} what="form" />
      </div>
    </section>
  );
}

function FringeReading({ composition, id }: { composition: Composition; id: PlateId }) {
  const other = id === 'a' ? 'b' : id;
  const spacing = useMemo(() => fringeSpacing(composition, 'a', other), [composition, other]);
  if (!composition.a.on || !composition[other].on) return null;
  return (
    <p className="hint" data-testid="fringes">
      {spacing === null
        ? `Plate ${other.toUpperCase()} runs in step with plate A, so there are no fringes.`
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
  const { studio, id, onPlate, target, onTarget, withColor, onKey } = props;
  const { composition, base, edit, editPlate } = studio;
  const plate = useShown(studio)[id];
  const mark = markFor(studio, onKey);
  // Another pattern goes back to what choosing it gives.
  const origins = useMemo(
    () =>
      base[id].pattern === plate.pattern ? base[id] : choosePattern(base, id, plate.pattern)[id],
    [base, id, plate.pattern],
  );
  const name = `Plate ${id.toUpperCase()}`;
  const power = useRef<HTMLElement>(null);
  const tab = (value: PlateId) => {
    const label = `Plate ${value.toUpperCase()}`;
    const { on: isOn, inks } = composition[value];
    return {
      value,
      label: isOn ? label : `${label}, off`,
      short: value === id ? label : value.toUpperCase(),
      mark: (
        <span
          className="plate-mark"
          data-off={!isOn || undefined}
          style={isOn ? { backgroundColor: inks[0] } : undefined}
        />
      ),
    };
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
          <Gallery
            name="Pattern"
            label={`${name} pattern`}
            hint={id === 'a' ? 'printed first, under the others' : 'measured against plate A'}
            value={plate.pattern}
            options={PATTERN_OPTIONS}
            across={8}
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
                origin={origins[key]}
                range={plateRange(id, plate, key)}
                onChange={(value) => editPlate(id, { [key]: value })}
                onReset={
                  plate[key] !== origins[key] && resets(studio, `${id}.${key}`)
                    ? () => editPlate(id, { [key]: origins[key] })
                    : undefined
                }
                mark={mark(pathName(`${id}.${key}`, composition), `${id}.${key}`)}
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
                mark={mark(`${name} position`, `${id}.x`, `${id}.y`)}
              />
            )}
          </div>
          {withColor && <PlateColor studio={studio} id={id} onKey={onKey} />}
          <Unseen studio={studio} what={id} />
          <FringeReading composition={composition} id={id} />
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

type ColorProps = Pick<SectionProps, 'studio' | 'onKey'>;

export function PlateColor({ studio, id, onKey }: ColorProps & { id: PlateId }) {
  const { editPlate } = studio;
  const composition = useShown(studio);
  const plate = composition[id];
  const name = `Plate ${id.toUpperCase()}`;
  return (
    <div className="plate-color">
      <div className="color-row">
        {onKey && (
          <KeyButton
            studio={studio}
            paths={plate.inks.map((_, i) => `${id}.ink.${i}`)}
            name={`the inks of ${name}`}
            onSelect={onKey}
          />
        )}
        <span aria-hidden="true">Inks</span>
        <Inks id={id} composition={composition} onChange={(change) => editPlate(id, change)} />
      </div>
      {plate.pattern === 'cubes' && plate.tone === 'turns' && plate.inks.length > 3 && (
        <p className="hint">A cube has three faces, so only its first three inks are printed.</p>
      )}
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

/** What happens to the whole sheet once it is printed. */
export function FinishSection({ studio, onKey }: ColorProps) {
  const { composition, base, edit } = studio;
  const { finish } = useShown(studio);
  const mark = markFor(studio, onKey);
  return (
    <section className="section" aria-label="Finish">
      <div className="section-head">
        <h3>Finish</h3>
        <p className="quiet">the whole sheet, once printed</p>
      </div>
      {FINISH_FIELDS.map(({ key, label, unit }) => {
        const set = (value: number) =>
          edit(`finish ${key}`, (current) => ({
            ...current,
            finish: { ...current.finish, [key]: value },
          }));
        const isChanged = finish[key] !== base.finish[key];
        return (
          <Row
            key={key}
            subject="Finish"
            label={label}
            unit={unit}
            value={finish[key]}
            origin={base.finish[key]}
            range={FINISH_RANGES[key]}
            onChange={set}
            onReset={
              isChanged && resets(studio, `finish.${key}`) ? () => set(base.finish[key]) : undefined
            }
            mark={mark(label, `finish.${key}`)}
          />
        );
      })}
      {composition.finish.grain > 0 && (
        <p className="hint">Grain is made of pixels. A saved SVG leaves it out.</p>
      )}
    </section>
  );
}

/** Every ink in turn, at least four stripes in all, so that a single ink reads as a print too. */
const stripesOf = (inks: readonly string[]) =>
  Array.from({ length: Math.ceil(4 / inks.length) * inks.length }, (_, i) => inks[i % inks.length]);

export function ColorSection({ studio, onKey, children }: ColorProps & { children?: ReactNode }) {
  const { edit } = studio;
  const composition = useShown(studio);
  const colors = usedColors(composition);
  return (
    <section className="section" aria-label="Color">
      <div className="section-head">
        <h3>Color</h3>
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
              {stripesOf(palette.inks).map((ink, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a stripe is its place in the row.
                <span key={i} style={{ backgroundColor: ink }} />
              ))}
            </button>
          );
        })}
      </div>
      <div className="color-row">
        {onKey && (
          <KeyButton studio={studio} paths={['ground']} name="the background" onSelect={onKey} />
        )}
        <span aria-hidden="true">Background</span>
        <Ink
          subject="Background"
          value={composition.ground}
          used={colors}
          onChange={(ground) => edit('ground', (current) => ({ ...current, ground }))}
          withCode
        />
      </div>
      {children}
    </section>
  );
}
