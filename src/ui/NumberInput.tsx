import { NumberField } from '@base-ui/react/number-field';
import { useRef } from 'react';

interface NumberInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onCommit(value: number): void;
}

/** A number that can be typed. It takes effect on Enter, blur or an arrow key, not on each digit. */
export function NumberInput({ label, onCommit, ...range }: NumberInputProps) {
  const typed = useRef(false);
  return (
    <NumberField.Root
      {...range}
      largeStep={range.step * 10}
      format={{
        maximumFractionDigits: range.step < 0.1 ? 2 : range.step < 1 ? 1 : 0,
        useGrouping: false,
      }}
      onValueChange={(value, details) => {
        if (details.reason === 'input-change') {
          typed.current = true;
          return;
        }
        // The field shows a rounded value. Passing through must not make that the real one.
        if (details.reason === 'input-blur' && !typed.current) {
          details.cancel();
          return;
        }
        typed.current = false;
        if (value !== null) onCommit(value);
      }}
    >
      <NumberField.Input
        className="number"
        aria-label={label}
        onFocus={() => {
          typed.current = false;
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          const input = event.currentTarget;
          // Leaving the field is what makes a number count. On a touch screen that also puts the
          // keyboard away, and elsewhere focus belongs where it was.
          input.blur();
          if (!window.matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true });
        }}
      />
    </NumberField.Root>
  );
}
