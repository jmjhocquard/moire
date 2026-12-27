import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { type CSSProperties, memo, type ReactNode, useLayoutEffect, useRef } from 'react';
import { useSlidingMark } from './motion';

interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: readonly {
    value: T;
    label: string;
    /** Shown in place of the label where there is little room. */
    short?: string;
    /** Stands before the word. */
    mark?: ReactNode;
    /** Takes the place of the word. */
    picture?: ReactNode;
  }[];
  onChange(value: T): void;
  /** Pictures in a row, where they do not run on in a strip. */
  across?: number;
  /** The option under a mouse, or null once it leaves. */
  onPoint?: (value: T | null) => void;
}

function AnyChoice<T extends string>(props: ChoiceProps<T>) {
  const { label, value, options, onChange, across, onPoint } = props;
  const group = useRef<HTMLDivElement>(null);
  const isGallery = across !== undefined;
  useSlidingMark(group, value);

  // In a strip the chosen picture may be out of sight when it appears, or after Undo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: another value is another place.
  useLayoutEffect(() => {
    const strip = group.current;
    const chosen = strip?.querySelector<HTMLElement>('[data-checked]');
    if (!isGallery || !strip || !chosen || strip.scrollWidth <= strip.clientWidth) return;
    const [outer, inner] = [strip.getBoundingClientRect(), chosen.getBoundingClientRect()];
    if (inner.left < outer.left || inner.right > outer.right) {
      strip.scrollLeft += inner.left + inner.width / 2 - outer.left - outer.width / 2;
    }
  }, [value, isGallery]);

  return (
    <RadioGroup
      ref={group}
      className={isGallery ? 'choice pictures' : 'choice'}
      style={{ '--across': across } as CSSProperties}
      aria-label={label}
      value={value}
      onValueChange={(next) => onChange(next as T)}
      onPointerLeave={() => onPoint?.(null)}
    >
      {options.map(({ value: own, label: name, short = name, mark, picture }) => (
        <Radio.Root
          key={own}
          value={own}
          className="option"
          aria-label={name}
          onPointerEnter={(event) => event.pointerType === 'mouse' && onPoint?.(own)}
        >
          {picture && <span className="tile">{picture}</span>}
          {mark}
          <span className="option-name" data-text={short}>
            {short}
          </span>
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}

/** One of several, as words or as pictures. */
export const Choice = memo(AnyChoice) as typeof AnyChoice;
