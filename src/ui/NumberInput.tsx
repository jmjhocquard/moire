import { NumberField } from '@base-ui/react/number-field';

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
  return (
    <NumberField.Root
      {...range}
      largeStep={range.step * 10}
      format={{
        maximumFractionDigits: range.step < 0.1 ? 2 : range.step < 1 ? 1 : 0,
        useGrouping: false,
      }}
      onValueChange={(value, details) => {
        if (value !== null && details.reason !== 'input-change') onCommit(value);
      }}
    >
      <NumberField.Input
        className="number"
        aria-label={label}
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
