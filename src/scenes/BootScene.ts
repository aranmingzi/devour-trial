import Phaser from 'phaser';
import { buildArt } from '../art';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    this.load.image('reef-panorama', new URL('../art/reef.png', import.meta.url).href);
  }

  create() {
    buildArt(this);
    this.scene.start('Menu');
  }
}