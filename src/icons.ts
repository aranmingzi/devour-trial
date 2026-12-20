const paths = {
  dna: 'M5 2c0 12 14 8 14 20M19 2c0 12-14 8-14 20M6 5h12M6 19h12M9 8h6M9 16h6',
  book: 'M12 6Q7 2 2 5v14q5-3 10 1 5-4 10-1V5q-5-3-10 1v14',
  lock: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M7 10V7a5 5 0 0 1 10 0v3M12 14v3',
  sound: 'M11 4 6 9H2v6h4l5 5zM15 9q3 3 0 6M18 5q7 7 0 14',
  mute: 'M11 4 6 9H2v6h4l5 5zM16 9l6 6m0-6-6 6',
  anchor: 'M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M12 8v14M7 11h10M2 15q1 5 10 7 9-2 10-7M2 18v-4l4 1m12 0 4-1v4',
  level: 'M3 18v-3h3v3zm7 0v-8h3v8zm7 0V5h3v13z',
  wave: 'M2 6q2 3 5 0 2 3 5 0 2 3 5 0 2 3 5 0M2 12q2 3 5 0 2 3 5 0 2 3 5 0 2 3 5 0M2 18q2 3 5 0 2 3 5 0 2 3 5 0 2 3 5 0',
  tick: 'm5 12 4 4L19 6',
  plus: 'M12 3v18M3 12h18',
  warning: 'M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v5m0 3v.2',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  left: 'M15 5 8 12l7 7',
  right: 'M9 5l7 7-7 7',
  trophy: 'M6 3h12q0 12-6 12T6 3M6 5H2q0 7 6 7m10-7h4q0 7-6 7m-4 3v5m-5 1h10',
  close: 'M6 6l12 12M18 6 6 18',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 1v6m0 10v6M1 12h6m10 0h6',
  mouse: 'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 2v8m-7 0h14',
  pause: 'M7 5h2v14H7zM15 5h2v14h-2z',
  coral: 'M12 21V11l-2-3V4M12 14l6-4V4m0 4 3-2M12 17l-7-5V7m0 4-3-2m10 11 7-4 1-3M8 21h8',
  thermal: 'M3 20h18L15 9H9ZM9 13l3 2 3-2M9 6 7 3m5 2V2m3 4 2-3',
  kelp: 'M12 21Q6 12 15 2q1 8-3 12M9 20Q3 17 3 9q5 2 5 8m7 3q0-8 6-12 0 9-6 12',
  glacial: 'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-.5L7 6m10 12-1-3.5 4-.5M4 14l4 .5L7 18M17 6l-1 3.5 4 .5',
  abyss: 'M14 2 4 14h7l-1 8 10-12h-7z',
};
export function icon(id: keyof typeof paths) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[id]}"/></svg>`;
}
