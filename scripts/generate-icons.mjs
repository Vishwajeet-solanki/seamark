#!/usr/bin/env node
/**
 * Renders Seamark's icon set from the SVG artwork below:
 *
 *   assets/images/icon.png                     1024² iOS / store icon (full bleed; iOS rounds it)
 *   assets/images/android-icon-background.png  432² adaptive-icon background (the sea)
 *   assets/images/android-icon-foreground.png  432² adaptive-icon foreground (beacon + waves, safe zone)
 *   assets/images/android-icon-monochrome.png  432² themed-icon layer (single colour)
 *   assets/images/splash-icon.png              512² splash mark (on the splash background colour)
 *   assets/images/favicon.png                  64² web favicon
 *
 * Run with `npm run icons` after changing the artwork.
 */
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'images');

const SEA_TOP = '#0E7490';
const SEA_BOTTOM = '#05364A';
const SHELL = '#F7F3EA';
const BEACON = '#F5A524';
const WAVE = '#5CC6DA';
const WAVE_DEEP = '#2B9DB8';

/** The beacon and waves on a 1024 canvas, centred on (512, 512). */
function mark({ mono = false } = {}) {
  const shell = mono ? '#FFFFFF' : SHELL;
  const light = mono ? '#FFFFFF' : BEACON;
  const band = mono ? 'none' : '#0B5F78';
  const wave = mono ? '#FFFFFF' : WAVE;
  const wave2 = mono ? '#FFFFFF' : WAVE_DEEP;
  return `
    <g>
      <!-- light rays -->
      <g stroke="${light}" stroke-width="26" stroke-linecap="round" opacity="${mono ? 1 : 0.95}">
        <path d="M374 318 L292 286" />
        <path d="M374 378 L292 398" />
        <path d="M650 318 L732 286" />
        <path d="M650 378 L732 398" />
      </g>
      <!-- roof and lantern -->
      <path d="M432 286 L512 214 L592 286 Z" fill="${shell}" />
      <rect x="446" y="286" width="132" height="98" rx="20" fill="${light}" />
      <rect x="430" y="380" width="164" height="30" rx="12" fill="${shell}" />
      <!-- tower -->
      <path d="M458 410 L566 410 L622 740 L402 740 Z" fill="${shell}" />
      ${mono ? '' : `<path d="M446 520 L578 520 L592 600 L432 600 Z" fill="${band}" />`}
      ${mono ? '<path d="M446 520 L578 520 L592 600 L432 600 Z" fill="#000000" opacity="0" />' : ''}
      <!-- waves -->
      <path d="M196 772 C 276 722, 356 722, 436 772 S 596 822, 676 772 S 796 722, 836 742"
            fill="none" stroke="${wave}" stroke-width="40" stroke-linecap="round" />
      <path d="M236 852 C 316 802, 396 802, 476 852 S 636 902, 716 852 S 816 812, 836 822"
            fill="none" stroke="${wave2}" stroke-width="34" stroke-linecap="round" />
    </g>`;
}

const sea = `
  <defs>
    <linearGradient id="sea" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${SEA_TOP}" />
      <stop offset="1" stop-color="${SEA_BOTTOM}" />
    </linearGradient>
    <radialGradient id="glow" cx="512" cy="330" r="330" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${BEACON}" stop-opacity="0.42" />
      <stop offset="1" stop-color="${BEACON}" stop-opacity="0" />
    </radialGradient>
  </defs>`;

const svg = (body, size = 1024) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`;

/** Scales the mark about the centre (adaptive icons keep content inside the middle ~61%). */
const scaled = (content, k) => `<g transform="translate(512 512) scale(${k}) translate(-512 -512)">${content}</g>`;

const icon = svg(`${sea}<rect width="1024" height="1024" fill="url(#sea)" /><circle cx="512" cy="330" r="330" fill="url(#glow)" />${scaled(mark(), 0.9)}`);
const background = svg(`${sea}<rect width="1024" height="1024" fill="url(#sea)" /><circle cx="512" cy="360" r="300" fill="url(#glow)" />`);
const foreground = svg(scaled(mark(), 0.6));
const monochrome = svg(scaled(mark({ mono: true }), 0.6));
const splash = svg(scaled(mark(), 0.92));

function render(name, source, width) {
  const png = new Resvg(source, { fitTo: { mode: 'width', value: width }, background: 'rgba(0,0,0,0)' }).render().asPng();
  writeFileSync(join(out, name), png);
  console.log(`${name} (${width}px, ${(png.length / 1024).toFixed(0)} KB)`);
}

render('icon.png', icon, 1024);
render('android-icon-background.png', background, 432);
render('android-icon-foreground.png', foreground, 432);
render('android-icon-monochrome.png', monochrome, 432);
render('splash-icon.png', splash, 512);
render('favicon.png', icon, 64);
