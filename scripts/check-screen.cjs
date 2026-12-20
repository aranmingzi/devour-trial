// Run after npm run build with electron scripts/check-screen.cjs.
// Separate ephemeral session so tests cannot spend the player's pearls or change progress.
const {app, BrowserWindow} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const out = path.resolve('screenshots');
fs.mkdirSync(out,{recursive:true});
app.commandLine.appendSwitch('force-device-scale-factor','1');
app.setPath('userData',path.join(out,'test-profile'));
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));

app.whenReady().then(async () => {
  const w = new BrowserWindow({width:1280,height:720,useContentSize:true,show:false,
    webPreferences:{offscreen:true,backgroundThrottling:false,partition:'checks',sandbox:true}});
  w.setMenu(null);
  w.setContentSize(1280,720);
  const web = w.webContents;
  web.on("paint",()=>{});
  web.setAudioMuted(true);
  web.on('console-message',(details)=>{ if (details.level==='error') console.error(details.message); });
  const run = code => web.executeJavaScript(code);
  const check = async expr => assert.ok(await run(expr),expr);
  const wait = async expr => {
    for (let i=0;i<100;i++) {
      if (await run(expr)) return;
      await delay(100);
    }
    throw Error('timeout '+expr+' '+JSON.stringify(await run('window.__errs')));
  };
  const shot = async name=>{
    await delay(670);
    const result = await web.capturePage();
    fs.writeFileSync(path.join(out,name+'.png'),result.toPNG());
    console.log(name,result.getSize());
  };
  const click = selector=>run(`document.querySelector('${selector}').click()`);
  const key = async (keyCode)=>{
    web.sendInputEvent({type:'keyDown',keyCode});
    await delay(80);
    web.sendInputEvent({type:'keyUp',keyCode});
    await delay(100);
  };
  const root = process.argv.includes('--packaged') ? 'release/win-unpacked/resources/app.asar/' : '';
  await w.loadFile(path.resolve(root+'dist/index.html'));
  await wait('!!document.querySelector("#dive")');
  await shot('01-menu');
  await check('document.querySelector(".expedition").getBoundingClientRect().width===innerWidth');
  await click('[data-fish="1"]');
  await check('document.querySelector("#dive").textContent.includes("实验室")');
  await key('E');
  await check('document.querySelector(".expedition").dataset.biome==="thermal"');
  await key('3');
  await shot('02-sword');
  w.setContentSize(960,540);
  await delay(220);
  await click('[data-fish="2"]');
  await key('E');
  await shot('03-angler');
  await click('[data-fish="3"]');
  await key('E');
  await shot('04-shark');
  await click('#dive');
  await shot('05-lab');
  await check(`document.querySelector('[data-action="close"]').getBoundingClientRect().bottom <= innerHeight`);
  await key('Escape');
  await check('!document.querySelector(".ov-panel")');
  await key('C');
  await shot('06-codex');
  await key('Escape');
  await key('E');
  await shot('07-abyss');
  await key('E');
  await key('1');
  await key('M');
  await check('document.querySelector("#sound").getAttribute("aria-label")==="开启音效"');
  w.setContentSize(1280,720);
  await delay(200);
  await key('Enter');
  await delay(900);
  console.log(await run('({errs:window.__errs,hidden:document.hidden,focus:document.activeElement?.tagName,phase:document.querySelector(".expedition")?.className,paused:__game.isPaused,t:__game.loop.frame,fps:__game.loop.actualFps,modal:document.querySelector(".ov-backdrop")?.dataset.modal})'));
  await wait('!!window.__gs?.p');
  await check('window.__gs.difficulty.id==="normal" && window.__gs.species.id==="coral_fin"');
  await check('window.__game.textures.exists("reef-panorama")');
  await check('window.__gs.playerSpr.frame.width === 408');
  await run('window.__gs.p.invuln = 30');
  await delay(1750);
  await shot('08-play');
  await key('Escape');
  await check('window.__gs.paused');
  await shot('09-pause');
  await key('Escape');
  await check('!window.__gs.paused');
  await run(`window.__gs.queueDraft('第 1 关 · 浅海珊瑚区', '体长突破 120 · 进化三选一', '选择一项强化')`);
  await wait('!!document.querySelector(".ov-card")');
  await key('2');
  await check(`document.querySelectorAll('.ov-card')[1].getAttribute("aria-pressed")==='true'`);
  await shot('10-draft');
  await key('Enter');
  await check('!window.__gs.overlay.isOpen && window.__gs.build.getActiveList().length>0');
  await click('.ov-pause');
  await check('window.__gs.paused');
  const elapsed = await run('window.__gs.elapsed');
  await key('M');
  await delay(100);
  await check('window.__gs.elapsed==='+elapsed);
  await click('[data-action="leave"]');
  await check('window.__gs.paused');
  await click('[data-action="leave"]');
  await wait('!!document.querySelector("#dive")');
  await check('document.querySelectorAll(".expedition").length===1');
  await check('document.querySelectorAll(".ov-pause").length===0');
  await click('#dive');
  await wait('!!document.querySelector(".ov-pause")');
  await check('!window.__gs.paused && !window.__gs.time.paused');
  await check(`window.__game.textures.getTextureKeys().filter(k=>k.startsWith('fish-')).every(k=>window.__game.textures.get(k).frameTotal===13)`);
  // Draw one labelled sample from every actual animation sheet, not menu mockups.
  const gallery = await run(`(()=>{
    const rows = [
      [['player','珊瑚猎鳍'],['player-sword','疾电剑鱼'],['player-angler','渊毒灯笼鱼'],['player-shark','巨颚深海鲨']],
      [['boss','深海霸主'],['boss-thermal','热泉利维坦'],['boss-kelp','幽毒古蛟'],['boss-glacial','极寒冰鲸'],['boss-abyss','深渊古鲸']],
      [['prey','幼鱼'],['silver','银鳍鱼'],['hunter','猎手'],['giant','巨兽'],['armored','甲壳鱼'],['brood','育雏母鱼']],
      [['puffer','毒刺河豚'],['puffer-inflated','鼓胀形态'],['eel','疾电雷鳗'],['leech','噬体血蛭鱼'],['koi','黄金锦鲤'],['jelly','幽渊冰水母'],['squid','幽墨乌贼']]
    ];
    const canvas = document.createElement('canvas');
    canvas.width=1440; canvas.height=1000;
    const c=canvas.getContext('2d');
    const g=c.createLinearGradient(0,0,0,1000);
    g.addColorStop(0,'#103b62'); g.addColorStop(1,'#031224');
    c.fillStyle=g; c.fillRect(0,0,1440,1000);
    c.fillStyle='#ffe384'; c.font='bold 34px Microsoft YaHei'; c.fillText('吞噬试炼',50,62);
    c.font='bold 18px Microsoft YaHei'; c.fillStyle='#90dfff'; c.fillText('海洋生物图谱',220,61);
    c.textAlign='center';
    for(let r=0; r<rows.length; r++){
      const y=[100,356,590,792][r], step=1360/rows[r].length;
      c.fillStyle='#83dbff44'; c.fillRect(50,y,1340,1);
      rows[r].forEach(([key,label],i)=>{
        const tex=window.__game.textures.get('fish-'+key);
        const fr=tex.get('0');
        const x=40+(i+.5)*step, cy=y+[110,99,82,88][r];
        const scale=Math.min(step*.95/fr.width, [215,179,145,128][r]/fr.height);
        const w=fr.width*scale,h=fr.height*scale;
        const dx=r<3 && key!=='player-sword' ? w*.08 : 0;
        c.drawImage(fr.source.image,fr.cutX,fr.cutY,fr.width,fr.height,x+dx-w/2,cy-h/2,w,h);
        c.fillStyle='#e6f7ff'; c.fillText(label,x,y+[226,201,171,175][r]);
      });
    }
    return canvas.toDataURL().split(',')[1];
  })()`);
  fs.writeFileSync(path.join(out,'11-species.png'),Buffer.from(gallery,'base64'));
  await run(`(()=>{
    const g=window.__gs;
    g.p.invuln=12;
    g.spawnBoss();
    const b = g.bosses[0];
    b.spr.setPosition(g.p.x+348,g.p.y);
    b.facing = Math.PI;
    b.timer=3;
  })()`);
  await wait('window.__gs.bossHudContainer.visible');
  await shot('12-boss');
  await run('window.dispatchEvent(new Event("blur"))');
  await check('window.__gs.paused');
  await key('Escape');
  await check('!window.__gs.paused');
  await check('!window.__errs.length');
  console.log('OK');
  app.exit(0);
}).catch(err=>{console.error(err);app.exit(1)});
