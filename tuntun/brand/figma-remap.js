// Figma plugin snippet used by tuntun-brand to re-skin pages 01-06 to tuntun/extension/tokens.css.
// Old brand (pine/santan/kunyit, Jakarta/Atkinson) -> tokens.css names. Gov mock colours and Inter are left alone.
const T = {
  ink: '#141413', cream: '#faf9f5', gray500: '#b0aea5', gray300: '#e8e6dc', accent: '#d97757',
  green: '#788c5d', accentStrong: '#c15f3c', muted: '#5e5d59', mutedOnInk: '#b0aea5', white: '#ffffff',
  error: '#b42318', errorTint: '#fdf1ee',
};
const MAP = {
  '#12312B': { any: T.ink }, '#1C4A41': { any: T.ink, opacity: 0.86 }, '#0B211D': { any: T.ink },
  '#FCF8F0': { any: T.cream }, '#F3ECDD': { any: T.gray300 }, '#E9DFCB': { any: T.gray300 },
  '#D9CFBC': { fill: T.gray300, stroke: T.ink, strokeOpacity: 0.12 },
  '#8C8579': { any: T.muted }, '#56605B': { any: T.muted }, '#A9BDB5': { any: T.mutedOnInk },
  '#F2B705': { any: T.accent, mark: T.accentStrong }, '#015FFD': { any: T.accentStrong, text: T.ink },
  '#1E6B47': { any: T.green, text: T.muted }, '#8A5A00': { any: T.ink }, '#FFF4D6': { any: T.gray300 },
  '#FDF0EE': { any: T.errorTint }, '#8E8A80': { any: T.gray500 },
};
const FONTS = {
  'Plus Jakarta Sans': { Regular: 'Regular', Medium: 'Medium', SemiBold: 'SemiBold', Bold: 'SemiBold', ExtraBold: 'SemiBold', fam: 'Poppins' },
  'Atkinson Hyperlegible Next': { Regular: 'Regular', Bold: 'SemiBold', Medium: 'Medium', SemiBold: 'SemiBold', fam: 'Lora' },
};
