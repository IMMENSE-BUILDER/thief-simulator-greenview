// Scripted heists through real key events: node scripts/playtest/heists.mjs [1|2|3|4|5|6|f]. Needs `npm run dev`; see run.mjs for URL and OUT.
import { open } from './run.mjs';
const T = await open(); const { p, ok, st, key, click, run } = T; const shot = (n) => T.shot(n).catch(() => console.log('no shot', n));
const J = () => st(() => { const s = __game.state, e = __game.ctx.economy; return { mode: s.mode, cash: Math.round(s.cash), stash: s.stash.map(i => i.item), pack: s.backpack.map(i => i.item), trunk: s.vehicles.van.trunk.map(i => i.item), sum: e.summary && { o: e.summary.outcome, seen: e.summary.seen, alarm: e.summary.alarm, forced: e.summary.forced, completed: e.summary.completed, n: e.summary.items.length } }; });
const go = async (body, max = 500) => { const r = await st(([b, m]) => { const f = new Function('bot', 'G', 'H', `return function*(){${b}}`)(bot, __game, (id) => __game.ctx.houses.find(h => h.id === id)); const q = bot.play(f(), m); return { t: q.t, ...bot.dump() }; }, [body, max]); console.log('  ', r.t, r.log.join(' | '), r.prompts.join(', ')); if (r.blocked.length) console.log('   blocked', r.blocked); return r; };
const home = async () => { await go(`yield* bot.board(); yield* bot.drive([[95, 0]], true)`, 200); await p.waitForTimeout(600); await run(.1); };
const only = process.argv[2] ?? '2', want = (k) => only.includes(k);
await click('[data-act=new]'); await p.waitForTimeout(500); await run(.2); await key('KeyX');
if (!want('1')) await st(() => __game.give(60000)); await home(); ok('empty trip', (await J()).sum.o === 'empty');
if (!want('1')) await key('Digit4'); for (const g of want("1") ? [] : want("6") || want("5") ? ['hackdevice', 'jammer', 'lockpick_pro', 'backpack_2', 'sneakers'] : ['binoculars', 'glasscutter', 'stethoscope', 'hackdevice', 'trunk_2', 'lockpick_pro', 'backpack_2', 'backpack_3', 'sneakers', 'jammer']) await click(`[data-act="buy:${g}"]`);
const leave = async (h = 1) => { await key('Digit6'); await run(.1); const s = `[data-act="hour:${h}"]`; await click((await p.$(s)) ? s : '[data-act="hour:2"]'); await click('[data-act=go]'); await p.waitForTimeout(500); await run(.2); };
if (want('2')) { // 102: pick the front door, guitar and hi-fi for the band, then the contract that forbids damage
  await key('Digit3'); await click('[data-act="accept:bands"]'); await click('[data-act="accept:nightshift"]'); await leave(2);
  await go(`const d=H('h102').openings.find(o=>o.kind==='door'&&o.exterior&&o.lock.type==='pins'); yield* bot.board(); yield* bot.drive([[45,2]]); yield* bot.exit(); yield* bot.frames(30); yield* bot.tap('Digit1'); yield* bot.goto(d.x,d.z+1.2,0); for(let k=0;k<30&&!/Pick/.test(bot.prompt()?.label??'');k++) { yield* bot.step(d.x-G.state.player.x,d.z-G.state.player.z); bot.only(); yield* bot.frames(6); } yield* bot.tap('KeyE'); yield* bot.frames(10); bot.note('mini '+G.ctx.heist.minigame+' '+bot.prompt()?.label)`); await shot('lock');
  ok('lockpick above HUD, HUD locked', await st(() => __game.ctx.heist.minigame === 'lockpick' && document.querySelector('.hud').inert && !!document.querySelector('.overlay .hm-root')));
  await key('Tab'); await key('KeyJ'); ok('panel keys ignored during a lock', await st(() => __game.ctx.ui.panel === null));
  await go(`if(G.ctx.heist.minigame) yield* bot.minigame(); yield* bot.take('h102','usb_drive'); yield* bot.take('h102','laptop'); yield* bot.take('h102','guitar'); yield* bot.load()`); await go(`yield* bot.take('h102','stereo'); yield* bot.load()`); console.log(await J());
  await home(); const j = await J(); console.log(j); ok('102 clean', j.sum && !j.sum.forced && !j.sum.alarm);
  await key('Digit3'); await shot('deliver'); await click('[data-act="deliver:bands"]'); await click('[data-act="deliver:nightshift"]'); ok('both contracts paid', await st(() => __game.state.contractsDone.join() === 'bands,nightshift'));
}
if (want('4')) { // 104: glass case with the cutter, wall safe with the dial
  await leave(2); await go(`yield* bot.board(); yield* bot.drive([[45,2]]); yield* bot.exit(); yield* bot.frames(30); yield* bot.take('h104','coin_collection'); yield* bot.take('h104','faberge_egg'); yield* bot.take('h104','bearer_bonds')`, 600); await shot('h104'); console.log(await J()); await home(); console.log(await J()); await key('Digit1'); await shot('d104');
}
if (want('3')) { await leave(2); await go(`const a=H('h103').alarm; yield* bot.board(); yield* bot.drive([[10,2]]); yield* bot.exit(); yield* bot.frames(30); yield* bot.cut('h103',0); yield* bot.goto(a.x,a.z,a.level); yield* bot.use(/larm|eypad|isarm/, ()=>!G.state.houses.h103.alarmArmed, a.x,a.z); yield* bot.take('h103','gaming_rig'); yield* bot.load();`, 600); await home(); console.log(await J()); }
if (want('6')) { // the sports car
  await key('Digit3'); await leave(2);
  await go(`yield* bot.board(); yield* bot.drive([[-60,2]]); yield* bot.exit(); yield* bot.frames(30); yield* bot.tap('Digit'+(G.state.hotbar.indexOf('jammer')+1)); bot.note('hotbar '+G.state.hotbar); bot.opt.jam=true; const a=H('h106').alarm, g=H('h106').openings.find(o=>o.kind==='garage'), any={through:()=>true}; const N=(n)=>G.ctx.ai.npcs.find(q=>q.name===n), V=N('Sergeant Voss'), A=N('Guard Ames'), O=N('Guard Ortiz'), dist=(n)=>Math.hypot(n.x+84,n.z); yield* bot.goto(-62,-19); yield* bot.when(()=>V.x<-88&&A.x<-88,'gate'); yield* bot.goto(-73.5,-19,0,any); yield* bot.goto(-62,-19); yield* bot.when(()=>V.x<-93&&A.x<-93&&dist(O)>8,'door'); yield* bot.goto(-82,-19); yield* bot.use(/garage|Pick|Open/i,()=>g.open,g.x,g.z); bot.note('garage '+g.open); yield* bot.take('h106','car_keys',any); bot.note('keys')`, 900); console.log(await J());
  await go(`const n=(q)=>q.name+' '+q.x.toFixed(0)+','+q.z.toFixed(0); yield* bot.board('sports'); bot.note(G.ctx.ai.npcs.filter(q=>q.houseId==='h106'&&q.present).map(n).join(' ')+' police '+JSON.stringify(G.ctx.ai.police)); bot.note('vehicle '+G.state.player.vehicle)`, 300); await shot('sports');
  await go(`bot.opt.speed=30; yield* bot.drive([[-78,-19],[-66,-17],[-58,-6],[-44,1],[95,0]], true)`, 300); await p.waitForTimeout(500); await run(.1); const e = await J(); console.log(e);
  ok('sports car home by driving it', e.stash.includes('sports_car')); await key('Digit3'); await shot('rossa'); console.log(await st(()=>[...document.querySelectorAll('[data-act^=deliver]')].map(b=>b.dataset.act)));
}
if (only.includes('1')) { // 101 with nothing but the starting kit and cash, over as many trips as it takes
  const trips = [['stamp_album', 'laptop', 'camera_dslr', 'stereo'], ['clock_antique', 'watch', 'necklace', 'console', 'tv32'], ['ring', 'cash_stack', 'earrings', 'silverware']];
  for (const [n, want] of trips.entries()) {
    await leave(2); await go(`yield* bot.board(); yield* bot.drive([[58,2]]); yield* bot.exit(); yield* bot.frames(30); yield* bot.tap('Digit1'); const w=${JSON.stringify(want)}; for (const i of w) { yield* bot.take('h101', i); if (G.state.carry) yield* bot.load(); } yield* bot.load();`, 900);
    if (n === 1) { await go(`yield* bot.board(); yield* bot.drive([[74,0]], true)`, 60); await shot('drive'); }
    await home(); const e = await J(); console.log(e, await st(() => [...__game.state.houses.h101.secured].length)); await key('Digit1'); await shot('debrief' + n);
    if (e.sum?.completed?.includes('h101')) { ok('101 completed by real trips, trip ' + (n + 1), true); break; } if (n === 2) ok('101 completed by real trips', false);
  }
}
if (only.includes('f')) { // the same contract with a crowbar through the door must not pay
  await key('Digit3'); await click('[data-act="accept:nightshift"]'); await leave(2);
  await go(`const d=H('h102').openings.find(o=>o.kind==='door'&&o.exterior&&o.lock.type==='pins'); yield* bot.board(); yield* bot.drive([[45,2]]); yield* bot.exit(); yield* bot.frames(30); yield* bot.goto(d.x,d.z+1.2,0); yield* bot.tap('Digit2'); yield* bot.use(/Force|Pry|Smash|crowbar/i, ()=>d.open||d.broken, d.x, d.z); bot.note('door broken '+d.broken); yield* bot.take('h102','usb_drive'); yield* bot.take('h102','laptop'); yield* bot.load()`);
  await home(); const e = await J(); console.log(e); await key('Digit3'); await p.waitForTimeout(2500); await shot('refused'); ok('forced entry recorded', !!e.sum?.forced); ok('contract refuses goods from a forced entry', await st(() => { const a = [...document.querySelectorAll('.sheet article')].find((q) => q.textContent.includes('Night Shift')); console.log(a?.innerText); return !!a && !a.querySelector('[data-act^="deliver"]:not([disabled])'); }), await st(() => [...document.querySelectorAll('.sheet article')].find((q) => q.textContent.includes('Night Shift'))?.innerText.replace(/\s+/g, ' ')));
}
if (only.includes('5')) { // 105: jam the cameras, enter behind the guard's back, stop the alarm, then the study
  await leave(2); await go(`const a=H('h105').alarm, any={through:()=>true}, D=G.ctx.ai.npcs.find(q=>q.name==='Officer Doyle'); yield* bot.board(); yield* bot.drive([[-2,-2]]); yield* bot.exit(); yield* bot.frames(30); yield* bot.tap('Digit'+(G.state.hotbar.indexOf('jammer')+1)); bot.opt.jam=true; yield* bot.goto(6,2); yield* bot.when(()=>D.z>28,'guard behind the house'); yield* bot.goto(6,10,0,any); yield* bot.goto(6,2); yield* bot.when(()=>D.z<28,'guard in front'); yield* bot.when(()=>D.z>28,'guard behind the house'); yield* bot.goto(6,17.3); yield* bot.goto(a.x,a.z,0,any); yield* bot.use(/larm|eypad/, ()=>!G.state.houses.h105.alarmArmed, a.x,a.z); yield* bot.take('h105','laptop',any); yield* bot.take('h105','watch_vintage',any)`, 900); await shot('h105'); console.log(await J()); await home(); const e = await J(); console.log(e); ok('105 back with loot', e.mode === 'hideout' && e.stash.includes('watch_vintage'));
}
await T.b.close();
