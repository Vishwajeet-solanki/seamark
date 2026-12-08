/**
 * KaTeX's font faces, declared at runtime against wherever public/fonts is
 * served from (scripts/sync-katex.mjs strips them from the bundled stylesheet,
 * whose relative URLs Metro cannot resolve).
 */
const FACES = [
  'AMS-Regular',
  'Caligraphic-Bold',
  'Caligraphic-Regular',
  'Fraktur-Bold',
  'Fraktur-Regular',
  'Main-Bold',
  'Main-BoldItalic',
  'Main-Italic',
  'Main-Regular',
  'Math-BoldItalic',
  'Math-Italic',
  'SansSerif-Bold',
  'SansSerif-Italic',
  'SansSerif-Regular',
  'Script-Regular',
  'Size1-Regular',
  'Size2-Regular',
  'Size3-Regular',
  'Size4-Regular',
  'Typewriter-Regular',
];

export function injectKatexFonts(base: string) {
  if (typeof document === 'undefined' || document.getElementById('smk-katex-fonts')) return;
  const css = FACES.map((face) => {
    const [family, variant = 'Regular'] = face.split('-');
    const weight = variant.includes('Bold') ? 700 : 400;
    const style = variant.includes('Italic') ? 'italic' : 'normal';
    return `@font-face{font-family:KaTeX_${family};src:url("${base}KaTeX_${face}.woff2") format("woff2");font-weight:${weight};font-style:${style};font-display:swap}`;
  }).join('\n');
  const el = document.createElement('style');
  el.id = 'smk-katex-fonts';
  el.textContent = css;
  document.head.appendChild(el);
}
