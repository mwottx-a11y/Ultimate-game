import Phaser from 'phaser';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/700.css';
import { buildAtlas } from './gfx/sprites.js';
import { World } from './gfx/world.js';
import { Audio } from './music/audio.js';
import { Conductor } from './conductor.js';
import { loadSave, save, persist, codexSeen, codexCaught } from './save.js';
import { hooks } from './sim/run.js';
import { getSpecies } from './data/species.js';
import { G } from './ui/kit.js';
import { TitleScene } from './ui/title.js';
import { WorldScene } from './ui/overworld.js';
import { BattleScene } from './ui/battle.js';

async function boot() {
  loadSave();
  const atlas = G.atlas = buildAtlas();
  G.world = new World(document.getElementById('three'), atlas, save.opts);
  G.audio = new Audio(save.opts);
  G.cond = new Conductor(G.audio);
  hooks.seen = (sp, star) => { codexSeen(sp, star, getSpecies(sp).anomaly ? getSpecies(sp).names : null); };
  hooks.caught = (sp, star) => { if (codexCaught(sp, star, getSpecies(sp).anomaly ? getSpecies(sp).names : null) && G.run) G.run.stats.newSpecies++; persist(); };
  try { await Promise.all([document.fonts.load('16px "Pixelify Sans"'), document.fonts.load('bold 16px "Pixelify Sans"')]); } catch (e) { /* fall back to monospace */ }

  const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
  class Boot extends Phaser.Scene {
    constructor() { super('boot'); }
    create() {
      const tex = this.textures.addCanvas('atlas', atlas.canvas);
      for (const k in atlas.frames) { const f = atlas.frames[k]; tex.add(k, 0, f.x, f.y, f.w, f.h); }
      atlas.listeners.push((k, f) => { if (tex.has(k)) tex.remove(k); tex.add(k, 0, f.x, f.y, f.w, f.h); G.atlasDirty = true; });
      this.scene.start('title');
    }
  }
  const game = new Phaser.Game({
    type: Phaser.WEBGL, parent: 'ui', transparent: true, banner: false,
    scale: { mode: Phaser.Scale.NONE, width: Math.round(window.innerWidth * dpr()), height: Math.round(window.innerHeight * dpr()), zoom: 1 / dpr() },
    render: { pixelArt: true, antialias: false, powerPreference: 'high-performance' },
    input: { activePointers: 3 }, audio: { noAudio: true }, scene: [Boot, TitleScene, WorldScene, BattleScene],
  });
  G.game = game; window.WILD = G;                                  // debug / test handle
  game.events.on('prestep', () => { if (G.atlasDirty) { G.atlasDirty = false; game.textures.get('atlas').refresh(); } });
  game.events.on('step', (time, delta) => { if (!G.hidden) G.cond.update(delta / 1000); });
  let rt = 0;
  const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { G.world.resize(); game.scale.setZoom(1 / dpr()); game.scale.resize(Math.round(window.innerWidth * dpr()), Math.round(window.innerHeight * dpr())); const st = game.canvas.style; st.width = window.innerWidth + 'px'; st.height = window.innerHeight + 'px'; }, 60); };
  window.addEventListener('resize', onResize); window.addEventListener('orientationchange', onResize);
  const unlock = () => { G.audio.unlock(); try { const p = screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (p && p.catch) p.catch(() => {}); } catch (e) { /* only installed or fullscreen apps may lock */ } };
  window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock); window.addEventListener('touchend', unlock);
  document.addEventListener('visibilitychange', () => { G.hidden = document.hidden; if (G.audio.ctx) { document.hidden ? G.audio.ctx.suspend() : G.audio.ctx.resume(); } });
  document.addEventListener('contextmenu', e => e.preventDefault());
}
boot();
