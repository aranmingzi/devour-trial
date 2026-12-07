import Phaser from 'phaser';
import { buildArt } from '../art';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    buildArt(this);
    this.scene.start('Menu');
  }
}