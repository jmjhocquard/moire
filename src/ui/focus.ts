/**
 * Moves focus once the page has changed, for actions that take away the control that had it. Popups
 * hand focus back to their button as they close, so this waits a little longer than they do.
 */
export function focusLater(find: () => Element | null | undefined): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const element = find();
      if (!(element instanceof HTMLElement)) return;
      element.focus({ preventScroll: true });
      element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }),
  );
}
