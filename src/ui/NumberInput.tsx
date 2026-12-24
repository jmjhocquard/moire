import { NumberField } from '@base-ui/react/number-field';

interface NumberInputProps {
  id?: string;
  label?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  largeStep?: number;
  /** Digits shown after the decimal point. */
  decimals: 0 | 1;
  onCommit(value: number): void;
}

/** A number that can be typed. It takes effect on Enter, blur or an arrow key, not on each digit. */
export function NumberInput({ id, label, decimals, onCommit, ...range }: NumberInputProps) {
  return (
    <NumberField.Root
      {...(id ? { id } : {})}
      {...range}
      format={{ maximumFractionDigits: decimals, useGrouping: false }}
      onValueChange={(value, details) => {
        if (value !== null && details.reason !== 'input-change') onCommit(value);
      }}
    >
      <NumberField.Input
        className="number"
        aria-label={label}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
    </NumberField.Root>
  );
}
