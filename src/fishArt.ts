import type Phaser from 'phaser';

export interface Palette {
  body: string; bodyTop: string; belly: string; fin: string; line: string;
  rim: string; glow: string; eyeGlow?: string; stripes?: number; spots?: boolean;
  spikes?: boolean; teeth?: boolean; boss?: boolean; armorFront?: boolean;
  broodSac?: boolean; brow?: boolean;
}

type Paint = string | CanvasGradient;
type Context = CanvasRenderingContext2D;
const palettes = new Map<string, Palette>();
const frames = 12;
const thumbnails = new Map<string, string>();

// Share a fixed portrait across the lab and the picker, even when the window changes DPI.
export function fishPortrait(key: string) {
  if (!thumbnails.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 132;
    const ctx = canvas.getContext('2d')!;
    ctx.translate(key === 'fish-player-sword' ? 120 : 140,70);
    ctx.scale(.63,.63);
    paintFish(ctx,key);
    thumbnails.set(key,canvas.toDataURL());
  }
  return thumbnails.get(key)!;
}
const tau = Math.PI * 2;

// Model coordinates: origin at the hit centre, facing right, 230 units per gameplay length.
// Each pose is drawn from the same articulated parts, including the menu close-up.
export function bakeFish(scene: Phaser.Scene, key: string, p: Palette) {
  palettes.set(key, p);
  const w = key.startsWith('fish-player') ? 408 : p.boss ? 504 : 192;
  const h = w * 2 / 3;
  bakePoses(scene,key,w,h,(ctx,phase) => {
    ctx.translate(w/2,h/2);
    ctx.scale(w/348,w/348);
    paintFish(ctx,key,phase);
  });
  return 230 * w / 348;
}

export function bakePoses(scene: Phaser.Scene, key: string, w: number, h: number,
  draw: (ctx: Context, phase: number) => void) {
  const sheet = scene.textures.createCanvas(key, w * 4, h * 3)!;
  const ctx = sheet.getContext();
  for (let i = 0; i < frames; i++) {
    const x = i % 4 * w, y = Math.floor(i / 4) * h;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.translate(x,y);
    draw(ctx,tau * i / frames);
    ctx.restore();
    sheet.add(String(i), 0, x, y, w, h);
  }
  sheet.refresh();
}

export function swimFrame(sprite: Phaser.GameObjects.Image, phase: number) {
  if (sprite.texture.frameTotal <= 1) return;
  const i = Math.floor(phase * frames / tau) % frames;
  if (+sprite.frame.name !== i) sprite.setFrame(String(i));
}

export function paintFish(c: Context, key: string, phase = 0, blink = 0) {
  const p = palettes.get(key)!;
  const coral = key === 'fish-player', sword = key === 'fish-player-sword';
  const shark = key === 'fish-player-shark', lamp = key === 'fish-player-angler';
  const whale = key === 'fish-boss-glacial', dragon = key === 'fish-boss-kelp';
  const lava = key === 'fish-boss-thermal', storm = key === 'fish-boss-abyss';
  const monster = p.boss || shark || p.armorFront;
  const ink = coral ? '#542039' : p.line;
  const wave = Math.sin(phase), flutter = Math.cos(phase);
  const gradient = (x: number, y: number, X: number, Y: number, ...colors: string[]) => {
    const g = c.createLinearGradient(x,y,X,Y);
    colors.forEach((v,i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  };
  const path = (d: string, fill: Paint | null, stroke: Paint = ink, w = 3) => {
    const shape = new Path2D(d);
    if (fill) { c.fillStyle = fill; c.fill(shape); }
    if (w) { c.strokeStyle = stroke; c.lineWidth = w; c.stroke(shape); }
    return shape;
  };
  const line = (d: string, col: Paint, w = 2) => path(d, null, col, w);
  const dot = (x:number, y:number, r:number, col: Paint, h = r, rot = 0) => {
    c.fillStyle = col;
    c.beginPath(); c.ellipse(x, y, r, h, rot, 0, tau); c.fill();
  };
  const light = (x:number, y:number, r:number, col:string) => {
    const g = c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0, col); g.addColorStop(1,col+'00');
    dot(x,y,r,g);
  };
  // Fins with a translucent membrane, branching rays, bevel and leading-edge light.
  const fin = (d:string, x:number,y:number, X:number,Y:number, rays:string, accent = p.glow) => {
    const edge = p.boss ? accent : coral ? '#ffcc53' : p.bodyTop;
    const root = coral ? '#ea3922' : p.fin;
    const finPath = path(d, gradient(x,y,X,Y,root, p.fin, edge), ink, 3.8);
    c.save(); c.clip(finPath);
    c.strokeStyle = ink+'90'; c.lineWidth = 11; c.stroke(finPath);
    c.strokeStyle = accent; c.lineWidth = 5; c.stroke(finPath);
    line(rays, ink+'65', 1.65);
    c.translate(0,-1.7);
    line(rays, p.rim+'95', 1.25);
    c.restore();
  };

  c.save();
  c.lineJoin = c.lineCap = 'round';
  if (key === 'fish-prey') c.scale(1, 0.78);
  if (key === 'fish-silver') c.scale(0.95, 1.1);

  // The caudal joint compresses as it swings away from the camera.
  c.save();
  c.translate(-72,0);
  c.rotate(wave * 0.16);
  c.scale(0.92 + flutter * 0.08, 1 - wave * wave * 0.055);
  const fork = shark || sword || p.boss || key === 'fish-hunter';
  const tail = shark ? 'M14 -6 C-36 -17 -25 -56 -87 -81 Q-58 -46 -56 -6 Q-61 25 -77 44 Q-42 40 -22 16 L14 6Z'
    : lava ? 'M8 -11 L-60 -61 L-49 -27 L-82 -36 L-63 2 L-80 33 L-48 28 L-62 63 L3 12Z'
    : dragon ? 'M5 -6 Q-25 -43 -84 -36 Q-58 -22 -52 -3 L-92 1 Q-51 26 -28 19 L-68 44 Q-3 40 5 9Z'
    : storm ? 'M5 -14 Q-35 -62 -56 -76 L-43 -29 L-84 -52 L-54 0 L-83 57 L-36 24 L-50 74 Q-8 33 5 12Z'
    : whale ? 'M4 -12 C-12 -49 -57 -79 -85 -67 Q-63 -25 -36 0 Q-76 33 -83 69 Q-29 65 4 11Z'
    : fork ? 'M12 -7 C-34 -12 -36 -61 -86 -66 Q-63 -32 -60 -10 L-50 0 Q-58 40 -77 61 Q-46 56 -23 22 L14 5Z'
    : lamp ? 'M10 -9 Q-49 -65 -79 -36 Q-64 -25 -85 -8 L-69 4 L-83 18 Q-63 58 -22 22 L10 10Z'
    : 'M12 -10 C-10 -7 -41 -60 -78 -47 Q-91 -40 -81 -15 Q-76 -3 -86 14 Q-94 36 -70 45 C-39 54 -25 14 12 10Z';
  fin(tail,0,0,-78,-14,'M-6 0 Q-45 -15 -78 -48 M-8 0 Q-44 -8 -85 -25 M-8 1 L-86 -6 M-8 2 L-83 16 M-6 3 Q-48 12 -79 36 M-15 9 Q-39 17 -69 44');
  if (coral) {
    line('M-71 -44 Q-52 -12 -70 30',ink,9);
    line('M-71 -44 Q-52 -12 -70 30','#fff0be',5);
  }
  c.restore();

  // Dorsal and pelvic fins sit behind the trunk.
  if (shark || sword) {
    fin(sword ? 'M33 -21 Q-5 -88 -83 -88 Q-51 -61 -81 -22 L-37 -11Z'
      : 'M23 -29 Q-10 -82 -57 -91 Q-31 -60 -62 -22Z',0,-18,-50,-85,
      'M5 -26 L-50 -83 M-16 -23 L-52 -75 M-35 -19 L-58 -66');
    fin('M-48 -17 L-87 -38 L-74 -11 L-49 -4Z',-50,-9,-85,-37,'M-57 -13 L-82 -33');
  } else if (lava) {
    // Chimney vents replace the dorsal spines of the thermal leviathan.
    for (const [x,y,r] of [[-68,-62,10],[-43,-85,15],[-10,-99,17],[21,-83,12]]) {
      c.save(); c.translate(x,y); c.rotate(-0.28);
      path(`M${-r} 0 l-6 61 h${r*2+14} L${r} 0Z`,gradient(-r,0,r,0,'#361333','#b34223','#4f1728'));
      line('M-6 2 L3 14 L-3 18 L7 36','#ff8226',3);
      dot(0,0,r+2,'#ff7236',6); dot(0,-1,r-1,'#fff48b',3.7);
      light(0,-1,23+4*wave,'#ffae35');
      c.restore();
    }
  } else if (monster || p.spikes) {
    const crown = whale ? 'M62 -34 L27 -94 L19 -64 L-26 -102 L-24 -71 L-77 -87 L-55 -50 L-95 -49 L-52 -15Z'
      : dragon ? 'M63 -26 Q-11 -107 -37 -98 Q-8 -72 0 -58 Q-45 -95 -84 -74 Q-59 -67 -53 -45 Q-81 -60 -105 -40 L-53 -10Z'
      : storm ? 'M47 -21 C30 -85 -59 -101 -107 -93 Q-77 -74 -87 -48 L-110 -29 L-58 -14Z'
      : 'M54 -35 Q33 -73 5 -88 L5 -63 L-44 -89 L-33 -60 L-81 -74 L-59 -43 L-105 -44 L-60 -12Z';
    fin(crown, 0,-34, -12,-91,'M40 -34 L12 -78 M4 -37 L-30 -82 M-29 -27 L-69 -68 M-51 -21 L-96 -43');
  } else {
    fin(coral ? 'M49 -38 C34 -69 0 -91 -38 -81 Q-62 -76 -57 -56 Q-92 -72 -89 -41 L-70 -12Z'
      : 'M41 -34 Q-5 -86 -63 -75 Q-45 -50 -82 -25 L-49 -13Z',
      0,-34,-18,-78,'M27 -39 Q16 -61 -4 -79 M11 -37 Q0 -69 -25 -81 M-9 -39 Q-18 -69 -44 -78 M-29 -28 L-55 -64 M-55 -20 L-86 -57');
  }
  fin('M-15 42 Q-45 71 -82 49 Q-58 44 -67 11 L-34 8Z',-22,22,-63,58,'M-43 26 L-68 55 M-35 28 L-53 57 M-27 29 L-37 55');
  if (!sword && !shark && !storm && !dragon) {
    fin('M37 38 Q36 78 -10 73 L-8 37Z',13,42,8,72,'M8 43 L-3 73 M16 43 L11 73 M23 45 L20 71');
  }

  const body = sword ? 'M-87 -8 C-45 -21 -24 -44 26 -34 Q55 -32 82 -14 L157 -20 Q160 -17 156 -15 L84 1 Q69 20 30 26 C-28 38 -50 13 -87 9Z'
    : shark ? 'M-87 -8 Q-30 -53 19 -47 Q67 -44 112 -4 Q115 1 109 4 L94 9 Q91 34 50 44 C-9 56 -51 12 -87 10Z'
    : lamp || p.broodSac ? 'M-84 -10 C-63 -45 -13 -80 48 -55 Q86 -44 93 0 Q110 66 24 65 C-45 68 -55 22 -84 12Z'
    : whale ? 'M-85 -9 C-36 -27 -26 -65 62 -61 Q102 -60 105 -26 Q119 54 47 61 C-17 65 -40 19 -85 10Z'
    : storm ? 'M-91 -11 Q-35 -57 13 -57 C82 -60 112 -33 116 -3 L104 3 Q101 44 57 47 C-20 51 -63 12 -91 13Z'
    : lava ? 'M-88 -15 L-45 -45 L-4 -60 L71 -60 L107 -27 L94 3 L111 15 L96 48 L47 68 L-5 55 L-88 15Z'
    : dragon ? 'M-90 -11 Q-35 -53 39 -47 Q69 -45 82 -23 L120 -10 L97 5 L111 15 Q95 48 48 44 C-10 43 -64 10 -90 11Z'
    : p.boss ? 'M-90 -9 C-39 -56 2 -77 63 -55 L55 -48 Q79 -41 105 -16 L97 2 L108 19 Q92 57 32 59 C-33 61 -49 12 -90 10Z'
    : p.teeth ? 'M-86 -9 C-19 -63 35 -69 95 -15 L88 3 L98 21 Q44 76 -23 42 Q-67 13 -86 10Z'
    : 'M-88 -12 C-56 -18 -39 -62 18 -58 C64 -56 85 -22 92 -1 Q99 1 94 9 C87 44 41 64 -7 53 C-41 46 -64 16 -88 13Z';
  const back = coral ? '#f7551b' : sword ? '#0060ad' : p.body;
  const base = gradient(0,-62,0,60,p.rim,p.bodyTop,back,p.body,p.fin,p.line);
  const shape = path(body, base, ink, 4.5);
  c.save(); c.clip(shape);
  light(15,-18,84,coral ? '#ffbd3e' : p.bodyTop);
  const pearl = gradient(0,-44,0,56,'#fffffa', p.belly, '#fffbe5', coral ? '#ffb470' : p.belly);
  const under = 'M-92 2 Q-40 1 0 20 Q40 35 128 -5 L125 78 L-90 70Z';
  path(under, pearl, p.line+'55', 1);
  if (coral) {
    const band = gradient(0,-62,0,53,'#68d5ff','#fffdfa','#fffde8','#ffd2b2');
    for (const d of [
      'M-78 -29 Q-59 -1 -76 26 L-60 39 Q-39 6 -58 -43Z',
      'M-31 -64 Q-14 -34 -32 -14 Q-40 -1 -29 14 Q-17 34 -24 59 L-1 63 Q9 33 -3 12 Q-11 0 6 -18 Q18 -35 -1 -67Z',
      'M36 -62 C6 -19 12 17 41 58 L59 53 C30 8 33 -36 60 -53Z'
    ]) path(d,band,'#70233a',5);
    path('M14 -46 C40 -72 78 -37 89 -9 L96 11 Q52 35 28 7 Q20 -18 37 -42Z',
      gradient(43,-45,50,24,'#ff8732','#ffb832','#ff7215'),ink,0);
  } else if (sword || shark) {
    path(sword ? 'M-79 -4 L-7 -25 L-24 -12 L48 -27 L-18 3 L-7 -10Z'
      : 'M-84 -6 Q-19 -30 39 -38 L-22 -16 L-5 -16 L-49 0Z',sword ? '#fff463' : '#831539',ink,0);
    if (sword) line('M74 -9 L153 -18','#fafffe',3);
  } else if (p.stripes) {
    for (let j = 0; j < p.stripes; j++) {
      c.save(); c.translate(13-j*34,0);
      path('M-14 -63 Q8 -24 -6 16 Q25 -15 12 -60Z',p.fin,ink,0);
      c.restore();
    }
  }
  if (dragon) {
    for (let j=0;j<3;j++) {
      c.save(); c.translate(-64+32*j,-28-j*1.5);
      path('M-10 8 Q9 -8 22 0 L11 11 L16 14 L-6 30 L0 12Z',p.fin,ink,2);
      line('M-5 8 L14 3 L6 12',p.glow,2);
      c.restore();
    }
  } else if (storm) {
    path('M-94 -7 Q-4 -57 81 -39 L42 -24 L3 4 L-8 -8 L-36 9Z',p.fin,ink,1);
    line('M-82 -4 L-45 -17 L-57 -1 L-1 -26 L-17 -7 L46 -29',p.glow,4);
    line('M-31 6 L13 -12 L2 1 L28 -3','#99caff',2);
  } else if (p.boss || p.armorFront) {
    const plate = gradient(0,-56,0,16,p.bodyTop,p.fin,p.line);
    for(let i=0; i<4; i++){
      c.save(); c.translate(10-i*24,i*i*2);
      path('M-27 -54 L-15 -8 L-2 9 L13 -28 L8 -61Z',plate,ink,2);
      line('M-22 -43 L-14 -13 L-3 3 L7 -21',p.glow,2.8);
      c.restore();
    }
    if (p.armorFront) path('M28 -62 L14 -26 L27 13 L51 34 L100 8 L99 -48Z',plate,ink);
    if (lava) line('M-79 -6 L-54 4 L-22 -5 L-31 9 L5 1 L-4 10 L24 10',p.glow,3.5);
    if (whale) for (let j=0;j<5;j++) line(`M${-19+j*10} 22 q14 25 62 38`,ink+'76',2);
  }
  if (p.spots || lamp || p.boss) {
    for (let i=0;i<18;i++) {
      const x = (i*37)%91-68, y = Math.sin(i*3.8)*22-9;
      dot(x,y,1+i%4, i%2 ? p.glow : p.line+'90');
    }
  }
  // Scattered highlights on the lateral line.
  for (let j=0;j<8;j++) {
    const x = -63 + j*11, y = -7 - Math.sin(j*0.4)*12;
    dot(x,y,2.4-j%3*0.54, p.boss ? p.glow : '#ffffffe0',1.7, -0.3);
  }
  c.strokeStyle = ink+'46'; c.lineWidth=13; c.stroke(shape);
  c.strokeStyle = p.rim+'bd'; c.lineWidth=6; c.stroke(shape);
  if (!sword) {
    dot(2,-44,29,'#ffffff42',5,-0.17);
    dot(9,-47,10,'#ffffffad',2.3,-0.1);
  }
  c.restore();

  if (lamp || p.broodSac) {
    const x = 81 + 4*wave, y = -63 + 4*flutter;
    const cord = `M18 -59 C22 -102 74 -110 ${x} ${y}`;
    line(cord,ink,7); line(cord,p.fin,3);
    light(x,y,32,p.glow);
    dot(x,y,12,ink); dot(x,y,10,p.fin); dot(x-1,y-1,7,'#f5ffdb');
    if (lamp) {
      line('M-5 -58 Q-44 -105 -68 -65',ink,6);
      line('M-5 -58 Q-44 -105 -68 -65',p.fin,2);
      light(-68,-65,22,p.fin); dot(-68,-65,6,'#bafffd');
    } else {
      for(let i=0;i<5;i++) dot(-16+i*14,39+7*Math.sin(i*.7),7,p.glow);
    }
  }
  if (whale) {
    path('M81 -37 L152 -89 L98 -17Z',gradient(93,-42,109,-25,'#faffff','#80cfff','#23649a'));
    line('M92 -36 L141 -78 M104 -44 L109 -37 M116 -57 L121 -53',p.rim,2.7);
  } else if (lava) {
    path('M38 -51 L77 -66 L103 -51 L114 -24 L81 -32 L55 -30Z','#592135');
    line('M54 -52 L76 -57 L99 -49 L105 -37','#ff9237',5);
    path('M66 38 Q105 27 118 -1 Q122 40 96 50 L68 48Z',gradient(86,0,96,50,'#ffed85','#f66018','#59202a'));
  } else if (storm) {
    const arch = `M74 -41 C108 -95 19 -71 ${39+9*flutter} -94`;
    line(arch,ink,7); line(arch,p.glow,3);
    light(39+9*flutter,-94,21,p.glow); dot(39+9*flutter,-94,6,'#edffff');
    path('M21 -10 Q-25 66 -105 89 Q-54 74 -41 31Z',p.fin,p.glow,2);
  } else if (key === 'fish-boss') {
    path('M62 -40 Q94 -51 97 -81 Q107 -45 79 -28Z',gradient(81,-65,81,-34,'#fff8bb','#ec7792','#773467'));
  }
  if (dragon) {
    path('M40 -34 L-2 -87 L26 -74 L27 -96 L62 -37Z',gradient(0,-99,0,-44,'#ffffaa','#7bc800','#16461f'));
    line('M24 -67 L46 -45 M32 -81 L51 -48','#e3ffcc',3);
    for (const j of [-1,1]) {
      const strand = `M81 21 Q67 ${78+j*13} 8 77 T-116 ${67+j*10+wave*12}`;
      line(strand,ink,6); line(strand,p.glow,2);
    }
  }

  // Gill slits, separate pectoral hinge, jaw and glassy eye.
  if (monster || sword) {
    for (let i=0;i<3;i++) {
      c.save(); c.translate(18+i*8, 0);
      line('M0 -7 Q-6 5 0 15',ink,3); line('M3 -6 Q-2 6 3 13',p.rim,1.5);
      c.restore();
    }
  } else line('M25 -2 Q19 19 41 30',ink+'88',2.2);
  c.save(); c.translate(12, monster || sword ? 6 : 11);
  c.rotate(-0.08 + flutter * 0.15);
  c.scale(1-0.09*wave,0.85+0.15*wave);
  fin(storm ? 'M0 -3 Q-35 2 -114 95 L-51 64 L-59 90 Q14 53 0 -3Z'
    : whale ? 'M0 0 C-70 37 -80 78 -62 75 Q6 53 6 8Z'
    : lava ? 'M0 -3 L-62 9 L-43 25 L-72 49 L-22 44 L-34 63 L2 27Z'
    : monster || sword ? 'M0 0 Q-34 0 -78 49 Q-31 45 2 16 Q8 5 0 0Z' :
    'M1 1 Q-17 -9 -48 6 Q-60 15 -43 27 Q-22 47 1 15 Q10 6 1 1Z',
    1,3,-44,25,'M-3 5 Q-25 2 -49 12 M-4 7 Q-25 9 -49 22 M-3 11 Q-25 15 -42 30 M-4 13 Q-16 22 -29 34');
  c.restore();
  if (whale || storm) {
    line(whale ? 'M49 12 Q82 21 105 6' : 'M43 8 Q73 14 108 2',ink,4);
    if (storm) for(let j=0;j<6;j++) dot(55+8*j,21-j*.8,2.3,p.glow);
  } else if (key === 'fish-boss') {
    path('M46 6 Q77 20 101 3 Q87 54 60 33Z','#350830');
    path('M53 11 L66 13 L63 34Z M69 12 L79 11 L76 23Z M82 11 L96 6 L86 32Z M67 36 L74 26 L80 35Z','#fff5c8',ink,1.5);
  } else if (p.teeth || shark || lamp) {
    c.save();
    c.translate(shark ? 9 : p.boss ? 6 : -2, shark ? -3 : 0);
    if (lamp) { c.translate(-12,0); c.scale(1.1,1.28); }
    path('M49 12 Q72 19 94 7 Q83 39 60 26Z','#3d112b',ink,2.8);
    path('M54 15 L63 17 L61 24Z M66 17 L76 15 L72 25Z M79 14 L89 10 L83 20Z M70 28 L76 21 L80 25Z','#fff6d4',ink,0);
    c.restore();
  } else if (!sword && !p.armorFront && !p.boss) {
    line('M67 12 Q79 26 94 7',ink,3.6);
    line('M64 14 Q66 10 70 10',ink,2.5);
    dot(51,15,8,'#ed404b88',3.8);
  } else line('M53 6 Q69 12 84 2',ink,2.6);

  const eyeX = sword ? 49 : monster ? 59 : 57;
  const eyeY = sword ? -12 : -13;
  const r = (p.boss || sword || shark) ? 11 : coral || lamp ? 18 : 15;
  c.save(); c.translate(eyeX,eyeY); c.scale(1,Math.max(.045,1-blink));
  if (p.eyeGlow) light(0,0,28,p.eyeGlow);
  dot(0,1,r+2.9,ink);
  dot(0,0,r,p.eyeGlow ?? '#fffffa');
  dot(2,0,r*.82,gradient(0,-r,0,r,ink,ink,p.eyeGlow ?? (coral ? '#09ddff' : p.glow)));
  dot(2,-1,r*.61,'#08122d');
  dot(-r*.23,-r*.42,r*.26,'white'); dot(r*.46,r*.16,r*.11,'#ffffff');
  if (p.brow) {
    line(`M${-r-5} -17 Q-3 -7 ${r+3} -6`,ink,6);
    line(`M${-r-3} -20 Q-2 -11 ${r+2} -10`,p.glow,2);
  }
  c.restore();
  c.restore();
}
