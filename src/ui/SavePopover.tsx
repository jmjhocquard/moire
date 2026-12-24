import { Popover } from '@base-ui/react/popover';
import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { useState } from 'react';
import { PNG_SIZES, type PngSize } from '../engine/export';

interface SavePopoverProps {
  busy: boolean;
  onSavePng(size: PngSize): void;
  onSaveSvg(): void;
}

export function SavePopover({ busy, onSavePng, onSaveSvg }: SavePopoverProps) {
  const [size, setSize] = useState<PngSize>(2000);
  return (
    <Popover.Root>
      <Popover.Trigger className="action action-primary">Save</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="positioner" side="top" align="end" sideOffset={8}>
          <Popover.Popup className="popup save">
            <Popover.Title className="popup-title">PNG width and height, in pixels</Popover.Title>
            <RadioGroup
              className="families"
              aria-label="PNG size in pixels"
              value={size}
              onValueChange={(next) => setSize(next as PngSize)}
            >
              {PNG_SIZES.map((option) => (
                <Radio.Root key={option} value={option} className="family">
                  {option}
                </Radio.Root>
              ))}
            </RadioGroup>
            <Popover.Close className="action" disabled={busy} onClick={() => onSavePng(size)}>
              Save PNG
            </Popover.Close>
            <Popover.Close className="action" onClick={onSaveSvg}>
              Save SVG
            </Popover.Close>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
