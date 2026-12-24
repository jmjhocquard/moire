import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import type { ReactNode } from 'react';

interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  /** `short` is shown in place of the label where there is little room. */
  options: readonly { value: T; label: string; short?: string; picture?: ReactNode }[];
  onChange(value: T): void;
}

/** One of several, as words or as pictures with their names underneath the pointer. */
export function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  const pictures = options.some((option) => option.picture);
  return (
    <RadioGroup
      className={pictures ? 'choice pictures' : 'choice'}
      aria-label={label}
      value={value}
      onValueChange={(next) => onChange(next as T)}
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          className="option"
          aria-label={option.label}
        >
          {option.picture}
          <span className="option-name">{option.short ?? option.label}</span>
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
