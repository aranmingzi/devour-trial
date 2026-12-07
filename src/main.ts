import Phaser from 'phaser';
import { H, W } from './config';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';

// 右键用于冲刺，屏蔽浏览器菜单
document.addEventListener('contextmenu', (e) => e.preventDefault());

const errs: string[] = [];
(window as any).__errs = errs;
window.addEventListener('error', (e) => errs.push('ERR: ' + (e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => errs.push('REJ: ' + String(e.reason)));

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#04141d',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    antialias: true,
    roundPixels: false,
    powerPreference: 'high-performance',
  },
  scene: [BootScene, MenuScene, GameScene],
});
(window as any).__game = game;