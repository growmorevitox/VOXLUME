/** VOXLUME app icon — single source for the SVG icon and every generated PNG size. */
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#101a33"/><stop offset="1" stop-color="#060912"/></radialGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset=".45" stop-color="#2E6BFF" stop-opacity=".45"/><stop offset="1" stop-color="#2E6BFF" stop-opacity="0"/></radialGradient>
    <radialGradient id="core" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="#fff"/><stop offset=".16" stop-color="#FFE6CC"/><stop offset=".42" stop-color="#FFB067"/><stop offset=".78" stop-color="#FF7A1A"/><stop offset="1" stop-color="#D9500A"/></radialGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF7A1A"/><stop offset=".45" stop-color="#FFB067"/><stop offset="1" stop-color="#3CC8FF"/></linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <g transform="translate(256 256)">
    <circle r="230" fill="url(#glow)"/>
    <circle r="200" fill="none" stroke="#FF7A1A" stroke-width="7" stroke-dasharray="34 20" opacity=".9"/>
    <circle r="174" fill="none" stroke="#3CC8FF" stroke-width="13" stroke-dasharray="148 34" stroke-linecap="round"/>
    <circle r="150" fill="none" stroke="url(#ring)" stroke-width="7"/>
    <circle r="128" fill="none" stroke="#fff" stroke-width="6" stroke-dasharray=".1 18" stroke-linecap="round" opacity=".85"/>
    <circle r="104" fill="url(#core)"/>
    <!-- V for VOXLUME, drawn as a sound-wave -->
    <path d="M-50 -34 L0 42 L50 -34" fill="none" stroke="#9A3412" stroke-opacity=".35" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M-50 -38 L0 38 L50 -38" fill="none" stroke="#fff" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
    <g fill="#fff" opacity=".9"><rect x="-82" y="-14" width="9" height="28" rx="4.5"/><rect x="73" y="-14" width="9" height="28" rx="4.5"/></g>
  </g>
</svg>`;
