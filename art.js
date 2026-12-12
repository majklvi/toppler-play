// Geometry in the original 640 × 350 EGA screen coordinates.
const bureaucratFigure = id => `
  <g id="${id}-figure" stroke-width="1.2">
    <ellipse cx="20" cy="21.6" rx="12" ry="3" fill="url(#contact-shadow)"/>
    <path id="${id}-foot-left" d="M15 17v5H9" fill="none" stroke="#000" stroke-width="2"/>
    <path id="${id}-foot-right" d="M22 17v5h6" fill="none" stroke="#000" stroke-width="2"/>
    <g id="${id}-torso">
      <ellipse id="${id}-body" cx="18.5" cy="13.5" rx="10" ry="5" fill="url(#bureaucrat-skin)" stroke="#290d25"/>
      <path id="${id}-teeth" d="M15 13h2v2h-2zm3 0h2v2h-2zm3 0h2v2h-2z" fill="#fff"/>
      <g id="${id}-eyes"><use href="#bureaucrat-eye" x="12.5" y="7.5"/><use href="#bureaucrat-eye" x="25.5" y="7.5"/></g>
    </g>
  </g>`;
const ART_DEFS = `
  <radialGradient id="pond-depth" cx=".28" cy=".12" r="1">
    <stop stop-color="#7478be"/><stop offset=".46" stop-color="#575fa5"/>
    <stop offset=".82" stop-color="#464b8d"/><stop offset="1" stop-color="#393e7a"/>
  </radialGradient>
  <linearGradient id="hud-sky" x2="0" y2="1">
    <stop stop-color="#8dceff"/><stop offset=".22" stop-color="#68b5fa"/>
    <stop offset=".88" stop-color="#5498da"/><stop offset="1" stop-color="#3871a8"/>
  </linearGradient>
  <radialGradient id="leaf-blade" cx=".32" cy=".22" r=".83">
    <stop stop-color="#d5d889"/><stop offset=".36" stop-color="#b9c169"/>
    <stop offset=".72" stop-color="#9ca650"/><stop offset="1" stop-color="#768640"/>
  </radialGradient>
  <radialGradient id="contact-shadow">
    <stop offset=".35" stop-color="#171a34" stop-opacity=".5"/>
    <stop offset=".78" stop-color="#171a34" stop-opacity=".27"/><stop offset="1" stop-color="#171a34" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="frog-skin" cx=".32" cy=".22" r=".83">
    <stop stop-color="#bcff80"/><stop offset=".41" stop-color="#5bec44"/>
    <stop offset=".72" stop-color="#1db32d"/><stop offset="1" stop-color="#13612b"/>
  </radialGradient>
  <radialGradient id="blue-eye" cx=".33" cy=".24" r=".77">
    <stop stop-color="#8eafff"/><stop offset=".5" stop-color="#394be9"/><stop offset="1" stop-color="#15166c"/>
  </radialGradient>
  <radialGradient id="amber-nose" cx=".33" cy=".23" r=".79">
    <stop stop-color="#ffe599"/><stop offset=".48" stop-color="#ffb629"/><stop offset="1" stop-color="#bd6517"/>
  </radialGradient>
  <radialGradient id="bureaucrat-skin" cx=".34" cy=".23" r=".79">
    <stop stop-color="#ff8b79"/><stop offset=".38" stop-color="#d34845"/><stop offset=".72" stop-color="#a52636"/><stop offset="1" stop-color="#63152a"/>
  </radialGradient>
  <radialGradient id="pink-eye" cx=".34" cy=".23" r=".82">
    <stop stop-color="#ffe0fc"/><stop offset=".5" stop-color="#f781df"/><stop offset="1" stop-color="#a33092"/>
  </radialGradient>
  <radialGradient id="orb-glaze" cx=".32" cy=".24" r=".8">
    <stop stop-color="#fff" stop-opacity=".52"/><stop offset=".44" stop-color="#fff" stop-opacity="0"/>
    <stop offset=".63" stop-color="#180e28" stop-opacity="0"/><stop offset="1" stop-color="#180e28" stop-opacity=".56"/>
  </radialGradient>
  <linearGradient id="coin-gold" x2=".68" y2="1">
    <stop stop-color="#fffabc"/><stop offset=".26" stop-color="#ffe879"/><stop offset=".56" stop-color="#f8cf47"/>
    <stop offset=".78" stop-color="#e7ad30"/><stop offset="1" stop-color="#ffe56c"/>
  </linearGradient>
  <g id="bureaucrat-eye"><ellipse rx="6.1" ry="3" fill="url(#pink-eye)" stroke="#30152e"/><path d="M-2.5-1.6h1.7" stroke="white" stroke-width="1.1" stroke-linecap="round"/></g>
  ${['enemy-0', 'enemy-1', 'replay'].map(bureaucratFigure).join('')}
  <pattern id="water" width="131" height="53" patternUnits="userSpaceOnUse">
    <g fill="none" stroke-linecap="round">
      <path d="M2 7q4 1.6 8 .1t8-.4M47 24q5 1.8 10-.4t9-.4M85 12q5 .7 11-.6M19 43q3 .9 7 .2M104 39q6 1.6 12-.5t9-.2" stroke="#252f69" opacity=".49" stroke-width="1.25"/>
      <path d="M3 5.7q3 1.2 7 .1M49 22.7q4 1.2 8-.4m-26 13q3 .9 7-.2M86 10.7q4 .7 8-.1M106 37.7q3.5.8 7 .1" stroke="#c1d9ff" opacity=".55" stroke-width="1.1"/>
    </g>
  </pattern>
  <linearGradient id="glint" x2="1" y2="0">
    <stop stop-color="#b3ddff" stop-opacity="0"/><stop offset=".36" stop-color="#c1e4ff" stop-opacity=".58"/>
    <stop offset=".64" stop-color="#afdaff" stop-opacity=".40"/><stop offset="1" stop-color="#acdaff" stop-opacity="0"/>
  </linearGradient>
  <pattern id="water-glints" width="157" height="67" patternUnits="userSpaceOnUse">
    <g fill="url(#glint)">
      <path d="M4 20q9 3 19 0t21-.8q-8-.8-20 2.3T4 20Z"/>
      <path d="M72 44q8 1.2 16-1.6t19-1q-8 .3-17 3T72 44Z"/>
      <path d="M118 10q5 1.4 12-.6t16-.4q-6-.2-14 1.9T118 10Z"/>
    </g>
  </pattern>
  <path id="blade-outline" d="M34.7 1C34 8.6 26 14.6 15.8 16.4L6.5 9.7l5.8 7.5C-3.3 20.2-22.8 16-31.2 8.9c-6.6-5.8-4.1-13.6 3.2-18.7C-18.4-16.5-3.7-19.4 10.1-16.9 24.7-14.4 35.6-7.9 34.7 1Z"/>
  <g id="leaf">
    <ellipse cx="1.8" cy="3.3" rx="36" ry="18.2" fill="url(#contact-shadow)"/>
    <use href="#blade-outline" y="1.3" fill="#4a663f" stroke="#455d48" stroke-width=".85"/>
    <use href="#blade-outline" fill="url(#leaf-blade)" stroke="#8ad8a6" stroke-width=".8"/>
    <g fill="none" stroke-linecap="round">
      <path d="M-32.5-3.4C-28-12-10-17.3 1-16.7" stroke="#f4f3bb" stroke-width=".85" opacity=".85"/>
      <path d="M6.5 9.7Q.8 2.4-15-9.6M1.9 4.7Q-8.3 1-24.8.4M-.7 2.2Q2.3-2.9 2.4-11M4.6 7.2Q14.3 4.8 23.3-1.7" stroke="#667b40" stroke-width=".86" opacity=".48"/>
      <path d="M6 8.8Q-.5.9-14.5-9.9" stroke="#f5e9a1" stroke-width=".65" opacity=".72"/>
    </g>
  </g>
  <g id="coin-rim" stroke="#000" stroke-width=".95">
    <ellipse cx="1" rx="14" ry="9" fill="#b57b26" stroke="#604420"/>
    <path d="m12-3.8 1.3-.1m-1 2.6 1.8-.2m-2.1 2.7 1.9-.3m-3 2.7 2-.3" fill="none" stroke="#ffda67" stroke-width=".85"/>
    <ellipse cx="-1" rx="12.6" ry="8.7" fill="url(#coin-gold)" stroke="#795422"/>
    <ellipse cx="-1" rx="10.6" ry="6.9" fill="none" stroke="#be922b" stroke-width=".7"/>
    <path d="M-12.5-.8Q-10-7.9-1.1-8" fill="none" stroke="#fff9c6" stroke-linecap="round"/>
  </g>
  <g id="coin"><use href="#coin-rim"/><path d="M-2.7-4.1h1.8v8.4" fill="none" stroke="#000" stroke-width="1.55"/></g>
  <g id="coin-two"><use href="#coin-rim"/><path d="M-4-2.6q.4-3 3.6-2.4 3.5.8 1.2 3.9L-3.8 4h6" fill="none" stroke="#000" stroke-width="1.55"/></g>
  ${Array.from({ length: 23 }, (_, i) =>
    '<g id="coin-' + (i + 3) + '"><use href="#coin-rim"/><text x="-1" y="4.3" text-anchor="middle" fill="#000" font-family="Georgia,serif" font-size="13" font-weight="bold">' + (i + 3) + '</text></g>'
  ).join('')}
  <g id="bureaucrat" stroke="#000" stroke-width="1.2">
    <ellipse rx="9" ry="5" fill="url(#bureaucrat-skin)"/>
    <path d="M-7 0q7 1.8 14 0" fill="none"/>
    <path d="M-3.5-.5h2.5v2h-2.5zm4.5 0h2.5v2H1z" fill="#fff" stroke="none"/>
    <ellipse cx="-5.5" cy="-6.5" rx="5" ry="3" fill="url(#pink-eye)"/><ellipse cx="5.5" cy="-6.5" rx="5" ry="3" fill="url(#pink-eye)"/>
    <path d="M-6.5-7.5h2m9 0h2" stroke="#fff"/>
  </g>
  <g id="orb" stroke="#000" stroke-width=".85">
    <ellipse cx="2.1" cy="2.7" rx="6.7" ry="3.3" fill="url(#contact-shadow)" stroke="none"/>
    <ellipse cx="1" rx="6.3" ry="4.3" fill="currentColor"/>
    <ellipse cx="1" rx="6.3" ry="4.3" fill="url(#orb-glaze)" stroke="none"/>
    <ellipse cx="-.9" cy="-1.6" rx="1.35" ry=".7" fill="#fff" stroke="none"/>
  </g>
  <g id="body">
    <ellipse cy=".2" rx="7.2" ry="5.05" fill="url(#frog-skin)" stroke="#17332c" stroke-width="1.1"/>
    <path d="M-5-1.7q.4-1.1 1.6-1.2" fill="none" stroke="#fff" stroke-width="1.15" stroke-linecap="round"/>
  </g>
  <g id="eye">
    <ellipse rx="3.1" ry="2.45" fill="url(#blue-eye)" stroke="#121932" stroke-width="1.05"/>
    <circle cx="-.9" cy="-.8" r=".65" fill="white"/>
  </g>
  <g id="nose">
    <ellipse rx="4.3" ry="3.65" fill="url(#amber-nose)" stroke="#492b19" stroke-width="1.1"/>
    <ellipse cx="-1.6" cy="-1.5" rx=".95" ry=".7" fill="#fff"/>
  </g>
  <g id="feet" fill="#000">
    <path d="M-3 3.4v4l-3.8.2v1.1h6V3.4zm6 0v4l3.8.2v1.1h-6V3.4z"/>
  </g>
  <g id="ally">
    <use href="#feet"/><use href="#body"/><use href="#eye" x="-4" y="-4.8"/>
    <use href="#eye" x="4" y="-4.8"/><use href="#nose" y="-.1"/>
  </g>
  <g id="cloud" stroke-linejoin="round">
    <path d="M-43-1q1-6 10-7 6-2 12 1 5-2 10 0 7-5 19-3 5 1 7 3 6-4 14-1 5-2 10 0 6 2 6 6 0 6-13 7-6 5-18 2-8 5-15 1-13 5-21-1-12 0-19-4Z" fill="#fff" stroke="#55aaff" stroke-width="1.1"/>
    <path d="M-40 1q8 5 15 1m-13-1q-3-7 8-8M-30 4q6-3 13 1t14 1m-17-12q4-3 10 0m-3 4Q-4 2 4-2m4 8q9 1 13-4m6-4q4-6 11-5M20 3q5 4 12 1" fill="none" stroke="#55aaff" stroke-width="1"/>
  </g>
  <g id="cross">
    <path d="M-4-22h8v10h14v8H4v26h-8V-4h-14v-8h14Z" fill="#000" stroke="#ffaa55" stroke-width="1.6"/>
    <path d="M-3.6 21v-26H-17v-6h14v-10h6" fill="none" stroke="#fff" stroke-width="1.5"/>
    <circle cy="-8" r="1.4" fill="blue"/><circle cx="-.6" cy="-8.5" r=".6" fill="#fff"/>
  </g>`;
