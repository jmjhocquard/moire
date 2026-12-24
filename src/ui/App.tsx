import { Button } from '@base-ui/react/button';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { useRef, useState } from 'react';
import { drift, headingFor } from '../engine/drift';
import { download, type PngSize, pngBlob, svgBlob } from '../engine/export';
import { DEFAULT_SEED, fileStem, PRESETS } from '../engine/presets';
import { fromSeed, MAX_SEED, nextSeed, toSeed } from '../engine/seeds';
import {
  editLayer,
  type Layer,
  type LayerId,
  type NumericKey,
  normalizeColor,
  normalizeLayer,
  type Settings,
  SHEET,
} from '../engine/settings';
import { Artwork, type Motion } from './Artwork';
import { ColorPicker } from './ColorPicker';
import { fringeReading, PARAMETERS } from './copy';
import { LayerRow } from './LayerRow';
import { NumberInput } from './NumberInput';
import { SavePopover } from './SavePopover';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import { Vernier } from './Vernier';

interface Composition {
  seed: number;
  settings: Settings;
}

function open(seed: number): Composition {
  return { seed, settings: fromSeed(seed) };
}

function isEdited({ seed, settings }: Composition): boolean {
  return JSON.stringify(settings) !== JSON.stringify(fromSeed(seed));
}

export function App() {
  const [composition, setComposition] = useState(() => open(DEFAULT_SEED));
  const [drifting, setDrifting] = useState(false);
  const [sliding, setSliding] = useState(false);
  const [parameter, setParameter] = useState<NumericKey>('rotation');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const motion = useRef<Motion>({ seconds: 0, heading: [1, 0] });
  const reducedMotion = usePrefersReducedMotion();

  const { seed, settings } = composition;
  const edited = isEdited(composition);

  function show(value: number) {
    const next = open(toSeed(value));
    motion.current = { seconds: 0, heading: headingFor(next.settings.b) };
    setComposition(next);
    setStatus('');
  }

  function randomize() {
    const next = nextSeed(seed);
    show(next);
    setStatus(`Seed ${next}`);
  }

  function edit(update: (settings: Settings) => Settings) {
    setComposition((current) => ({ ...current, settings: update(current.settings) }));
    setStatus('');
  }

  function change(id: LayerId, update: Partial<Layer>) {
    edit((current) => ({ ...current, [id]: editLayer(current[id], update) }));
  }

  /** The settings as currently drawn, including any drift. */
  function onScreen(): Settings {
    if (!drifting) return settings;
    const { seconds, heading } = motion.current;
    return { ...settings, b: normalizeLayer(drift(settings.b, seconds, heading), settings.b) };
  }

  function toggleDrift() {
    if (drifting) {
      // Keep the frame on screen by writing its position into the sliders.
      setComposition({ seed, settings: onScreen() });
      setStatus('');
    } else if (reducedMotion) {
      setStatus('Your system prefers less motion, so drift runs at half speed.');
    }
    motion.current = { seconds: 0, heading: headingFor(settings.b) };
    setDrifting(!drifting);
  }

  function reset() {
    setDrifting(false);
    show(seed);
  }

  async function savePng(size: PngSize) {
    const name = `${fileStem(seed, edited || drifting)}.png`;
    setSaving(true);
    setStatus('Saving PNG');
    try {
      download(await pngBlob(onScreen(), size), name);
      setStatus(`Saved ${name}, ${size} by ${size} pixels.`);
    } catch {
      setStatus('This browser could not create the PNG. Try a smaller size, or save as SVG.');
    } finally {
      setSaving(false);
    }
  }

  function saveSvg() {
    const name = `${fileStem(seed, edited || drifting)}.svg`;
    download(svgBlob(onScreen(), SHEET), name);
    setStatus(`Saved ${name}.`);
  }

  return (
    <main className="app" data-sliding={sliding || undefined}>
      <header className="head">
        <h1>Moiré</h1>
        <p className="fringes">{fringeReading(settings)}</p>
      </header>

      <div className="sheet">
        <Artwork
          settings={settings}
          drifting={drifting}
          motion={motion}
          speed={reducedMotion ? 0.5 : 1}
          onSlide={(shiftX, shiftY) => change('b', { shiftX, shiftY })}
          onSlidingChange={setSliding}
        />
      </div>

      <div className="panel">
        <section className="layers" aria-label="Layers">
          <LayerRow id="a" layer={settings.a} onChange={(update) => change('a', update)} />
          <LayerRow id="b" layer={settings.b} onChange={(update) => change('b', update)} />
        </section>

        <section className="verniers" aria-label="Geometry">
          <ToggleGroup
            className="parameters"
            aria-label="Parameter to adjust"
            value={[parameter]}
            onValueChange={([next]) => next && setParameter(next as NumericKey)}
          >
            {PARAMETERS.map(({ key, label }) => (
              <Toggle key={key} value={key} className="parameter">
                {label}
              </Toggle>
            ))}
          </ToggleGroup>
          {PARAMETERS.map((item) => (
            <Vernier
              key={item.key}
              parameter={item}
              settings={settings}
              active={item.key === parameter}
              onChange={(id, value) => change(id, { [item.key]: value })}
            />
          ))}
          <p className="hint">
            {settings.b.visible
              ? 'Drag the artwork to slide layer B over layer A.'
              : 'Show layer B to drag it or let it drift.'}
          </p>
        </section>

        <section className="presets" aria-label="Presets">
          <ul>
            {PRESETS.map((preset) => (
              <li key={preset.seed}>
                <button
                  type="button"
                  className="preset"
                  aria-pressed={preset.seed === seed}
                  data-edited={(preset.seed === seed && edited) || undefined}
                  onClick={() => show(preset.seed)}
                >
                  {preset.name}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="origin" aria-label="Seed and background">
          <div className="field">
            <label htmlFor="seed">Seed</label>
            <NumberInput
              id="seed"
              value={seed}
              min={0}
              max={MAX_SEED}
              step={1}
              decimals={0}
              onCommit={show}
            />
          </div>
          <div className="field">
            <span aria-hidden="true">Background</span>
            <ColorPicker
              subject="Background"
              value={settings.background}
              onChange={(color) =>
                edit((current) => ({
                  ...current,
                  background: normalizeColor(color, current.background),
                }))
              }
            />
          </div>
          <a href="https://github.com/jmjhocquard/moire">Source code</a>
        </section>
      </div>

      <footer className="actions">
        <p className="status" role="status">
          {status}
        </p>
        <Button
          className="action"
          disabled={!settings.b.visible && !drifting}
          focusableWhenDisabled
          onClick={toggleDrift}
        >
          {drifting ? 'Pause drift' : 'Start drift'}
        </Button>
        <Button className="action" onClick={randomize}>
          Randomize
        </Button>
        <Button
          className="action"
          disabled={!edited && !drifting}
          focusableWhenDisabled
          onClick={reset}
        >
          Reset
        </Button>
        <SavePopover busy={saving} onSavePng={savePng} onSaveSvg={saveSvg} />
      </footer>
    </main>
  );
}
