import { NumberField } from '@base-ui/react/number-field';

interface NumberInputProps {
  id?: string;
  label?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  largeStep?: number;
  disabled?: boolean;
  onCommit(value: number): void;
}

const FORMAT = { maximumFractionDigits: 1, useGrouping: false } as const;

/** A number that can be typed. It takes effect on Enter, blur or an arrow key, not on each digit. */
export function NumberInput({ id, label, disabled = false, onCommit, ...range }: NumberInputProps) {
  return (
    <NumberField.Root
      {...(id ? { id } : {})}
      {...range}
      disabled={disabled}
      format={FORMAT}
      locale="en-US"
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
