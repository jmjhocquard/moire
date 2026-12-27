import type { ReactNode } from 'react';

/** A control with its name in front of it. The control carries its own label for screen readers. */
export function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="setting">
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}
