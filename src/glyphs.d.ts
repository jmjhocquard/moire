declare module 'virtual:glyphs' {
  import type { FormKind, Pattern } from './engine/composition';

  /** Images whose opacity is the ink. The build draws them, see glyphs.config.ts. */
  const glyphs: Record<FormKind | Pattern, string>;
  export default glyphs;
}
