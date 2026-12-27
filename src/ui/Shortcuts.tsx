import { Dialog } from '@base-ui/react/dialog';
import { Switch } from '@base-ui/react/switch';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const STORE = 'moire.shortcuts';

export interface Shortcut {
  /** The key as `KeyboardEvent.key` gives it, in lower case. */
  key: string;
  /** What to print on the keycap, if not the key itself. */
  cap?: string;
  name: string;
  run(): void;
}

/** Letters go to menus, lists and text fields first. */
const TAKES_KEYS = 'input:not([type=range]), select, textarea, [role=menu], [role=dialog]';
const PRESSABLE = 'button, a, [role=button], [role=radio], [role=switch], [role=tab]';

/** Shortcuts of a single key, which can be turned off for people who press keys by accident. */
export function useShortcuts(shortcuts: Shortcut[]) {
  const [on, setOn] = useState(() => {
    try {
      return window.localStorage.getItem(STORE) !== 'off';
    } catch {
      return true;
    }
  });
  const latest = useRef(shortcuts);
  latest.current = shortcuts;
  useEffect(() => {
    if (!on) return;
    const press = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(TAKES_KEYS)) return;
      if (event.key === ' ' && target?.closest(PRESSABLE)) return;
      const found = latest.current.find(({ key }) => key === event.key.toLowerCase());
      if (!found) return;
      event.preventDefault();
      found.run();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [on]);
  return {
    on,
    turn(next: boolean) {
      setOn(next);
      try {
        window.localStorage.setItem(STORE, next ? 'on' : 'off');
      } catch {
        // Without storage the choice lasts until the page closes.
      }
    },
  };
}

interface ShortcutHelpProps {
  shortcuts: Shortcut[];
  state: ReturnType<typeof useShortcuts>;
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Address of the source code. */
  source: string;
  /** Used with fingers, so gestures come first. */
  touch: boolean;
}

const GESTURES = [
  ['One finger on the artwork', 'Move the form, or the plate chosen with Drag'],
  ['Two fingers', 'Make it larger or smaller, and turn it'],
  ['A tap on a slider', 'Set it there'],
  ['Two taps on a slider', 'Bring the original value back'],
] as const;

const FIXED = [
  ['Ctrl Z', 'Undo'],
  ['Ctrl Shift Z', 'Redo'],
  ['Esc', 'Show the controls again'],
  ['Shift + arrow', 'Ten steps of a slider'],
  ['Delete', 'On a slider: back to the original value. On a key: remove it'],
] as const;

export function ShortcutHelp(props: ShortcutHelpProps) {
  const { shortcuts, state, open, onOpenChange, source, touch } = props;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="backdrop" />
        <Dialog.Popup className="popup dialog">
          <div className="dialog-head">
            <Dialog.Title className="popup-title">
              {touch ? 'Gestures' : 'Keyboard shortcuts'}
            </Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="Close">
              <X aria-hidden="true" />
            </Dialog.Close>
          </div>
          {touch && (
            <>
              <dl className="keys">
                {GESTURES.map(([gesture, effect]) => (
                  <div key={gesture}>
                    <dt>{gesture}</dt>
                    <dd>{effect}</dd>
                  </div>
                ))}
              </dl>
              <h3 className="popup-title">With a keyboard</h3>
            </>
          )}
          <Switch.Root className="switch" checked={state.on} onCheckedChange={state.turn}>
            <span className="switch-word">Shortcuts of a single key</span>
            <Switch.Thumb className="switch-thumb" />
          </Switch.Root>
          <dl className="keys">
            {shortcuts.map(({ key, cap, name }) => (
              <div key={key} data-off={!state.on || undefined}>
                <dt>
                  <kbd>{cap ?? key.toUpperCase()}</kbd>
                </dt>
                <dd>{name}</dd>
              </div>
            ))}
            {FIXED.map(([keys, name]) => (
              <div key={keys}>
                <dt>
                  <kbd>{keys}</kbd>
                </dt>
                <dd>{name}</dd>
              </div>
            ))}
          </dl>
          <p className="hint">
            Everything is drawn in your browser. What you keep stays in it, and nothing is sent.{' '}
            <a className="source" href={source}>
              Source code
            </a>
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
