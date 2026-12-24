import { buildScene, format, type LayerShape } from './scene';
import type { Settings } from './settings';

function layerMarkup(layer: LayerShape): string {
  const dash = layer.dash ? ` stroke-dasharray="${layer.dash}" stroke-linecap="round"` : '';
  return `<path id="layer-${layer.id}" transform="${layer.transform}" d="${layer.d}" fill="none" stroke="${layer.stroke}" stroke-width="${format(layer.strokeWidth)}"${dash}/>`;
}

/** Serialize a composition to a standalone SVG document, `pixels` wide and high. */
export function toSvg(settings: Settings, pixels: number): string {
  const { size, background, layers } = buildScene(settings);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${pixels}" height="${pixels}" viewBox="0 0 ${size} ${size}">`,
    `<clipPath id="sheet"><rect width="${size}" height="${size}"/></clipPath>`,
    `<rect width="${size}" height="${size}" fill="${background}"/>`,
    `<g clip-path="url(#sheet)">`,
    ...layers.map(layerMarkup),
    '</g>',
    '</svg>',
    '',
  ].join('\n');
}
