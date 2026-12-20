import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../vendor/three.module.js';

// Runs gameplay modules with real Three.js objects and a tiny DOM/input shim.
// This is an interaction smoke test, not a renderer/browser substitute.
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
const globalHandlers = new Map();
globalThis.addEventListener = (name, fn) => { const list = globalHandlers.get(name) || []; list.push(fn); globalHandlers.set(name, list); };
globalThis.document = {
  createElement() { return { id: '', textContent: '', innerHTML: '', style: {}, appendChild() {}, querySelector() { return { textContent: '' }; } }; },
  body: { appendChild() {} },
};
const source = await readFile(new URL('../src/wildlife.js', import.meta.url), 'utf8');
const patched = source.replace("from 'three'", `from '${new URL('../vendor/three.module.js', import.meta.url).href}'`);
const wildlife = await import(`data:text/javascript;base64,${Buffer.from(patched).toString('base64')}`);
const listeners = new Map();
const input = new Set();
const game = {
  THREE, scene: new THREE.Scene(), time: 0,
  world: { size: 640, heightAt: () => 0, landmarks: { stand: { x: -150, z: -40 } } },
  vehicle: { body: { position: new THREE.Vector3(0, 0, 0) }, speed: 0 },
  player: { onFoot: true, position: new THREE.Vector3(54, 0, -34), moving: false, running: false, health: 100, damage(amount) { this.health = Math.max(0, this.health - amount); } },
  inventory: { meat: 0, hide: 0 }, input: { down: code => input.has(code) },
  events: { on(name, fn) { const list = listeners.get(name) || []; list.push(fn); listeners.set(name, list); }, emit(name, data) { for (const fn of listeners.get(name) || []) fn(data); } },
};
await wildlife.init(game);
assert.equal(game.wildlife.targets.length, 9, 'should expose 7 deer and 2 wolves to rifle raycast');
assert.equal(game.wildlife.animals.filter(a => a.kind === 'deer' && Math.hypot(a.position.x + 150, a.position.z + 40) < 35).length, 3, 'hunting tutorial should have a local deer group near the stand');
const deer = game.wildlife.animals[0];
const impact = deer.target.center.clone();
deer.target.onHit(1, impact, new THREE.Vector3(1, 0, 0));
assert.equal(deer.health, 1, 'first rifle hit should wound deer');
assert.equal(deer.target.alive, true, 'first hit should not instantly kill deer');
deer.target.onHit(1, impact, new THREE.Vector3(1, 0, 0));
assert.equal(deer.state, 'dead', 'second rifle hit should drop deer');
assert.equal(deer.target.alive, false, 'dead deer should leave rifle targets');
game.player.position.copy(deer.position);
input.add('KeyE');
game.time += 0.016;
wildlife.update(game, 0.016);
assert.equal(game.inventory.meat, 3, 'deer harvest should add three meat');
assert.equal(game.inventory.hide, 1, 'deer harvest should add one hide');
assert.equal(deer.harvested, true, 'harvested carcass should only be available once');
input.clear();
const other = game.wildlife.animals[1];
game.events.emit('shot', { origin: other.position.clone().add(new THREE.Vector3(-3, 1, 0)), hit: false });
assert.equal(other.state, 'flee', 'a rifle report should startle nearby uninjured herd members');
other.state = 'idle';
game.vehicle.body.position.copy(other.position).add(new THREE.Vector3(-3, 0, 0));
game.vehicle.speed = 5;
game.player.onFoot = false;
wildlife.update(game, 0.016);
assert.equal(other.state, 'flee', 'nearby deer should flee from a moving vehicle');
game.time += 0.13; wildlife.update(game, 0.13);
assert.ok(Math.abs(other.group.rotation.y - Math.atan2(-other.dir.z, other.dir.x)) < 1e-8, 'animal nose should face its actual travel direction');
assert.ok(other.legs.some(leg => Math.abs(leg.rotation.z) > 0.05), 'running gait should swing legs forward and back');
const wolf = game.wildlife.animals.find(a => a.kind === 'wolf');
game.weather = { daylight: 0 }; game.player.onFoot = true; game.player.position.copy(wolf.position).add(new THREE.Vector3(0, 0, 5));
for (let i = 0; i < 360; i++) { game.time += 1 / 60; wildlife.update(game, 1 / 60); }
assert.ok(game.player.health < 100, 'a night wolf that reaches a player should deal damage');
console.log('PASS wildlife smoke: target API, 2-shot kill, one-time harvest, herd flee, night wolf bite');

const weatherSource = await readFile(new URL('../src/weather.js', import.meta.url), 'utf8');
const weatherPatched = weatherSource.replace("from 'three'", `from '${new URL('../vendor/three.module.js', import.meta.url).href}'`);
const weatherModule = await import(`data:text/javascript;base64,${Buffer.from(weatherPatched).toString('base64')}`);
game.world.sun = new THREE.DirectionalLight('#fff', 1);
game.world.hemi = new THREE.HemisphereLight('#fff', '#444', 1);
game.world.cabins = [];
game.world.sky = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
game.scene.background = new THREE.Color('#dfe6ee');
game.scene.fog = new THREE.Fog('#dfe6ee', 60, 420);
let nightEvents = 0;
game.events.on('night', () => nightEvents++);
await weatherModule.init(game);
game.time = 60;
weatherModule.update(game, 1 / 60);
assert.ok(game.weather.storm > 0.14, 'storm should raise snowfall after the clear opening');
assert.ok(game.scene.fog.far < 420, 'storm should reduce visibility via fog');
game.time = 350;
weatherModule.update(game, 1 / 60);
assert.ok(game.weather.daylight < 0.1, 'day cycle should reach night');
assert.ok(game.world.sky.material.color.r < 0.3, 'sky material should darken at night');
assert.ok(Math.abs(game.weather.sunDir.length() - 1) < 1e-8, 'sun direction should remain normalized for world shadow tracking');
assert.ok(nightEvents >= 1, 'night transition should emit an event for lights/audio');
game.time = 1200;
weatherModule.update(game, 1 / 60);
assert.ok(game.weather.daylight > 0.7, 'day cycle should return to daylight');
game.time = 1044; weatherModule.update(game, 1 / 60);
assert.ok(Math.abs(game.weather.timeOfDay - 0.25) < 0.01, 'documented timeOfDay should map sunrise to 0.25');
console.log('PASS weather smoke: storm intensity, fog visibility, night/day transition');


const playerSource = await readFile(new URL('../src/player.js', import.meta.url), 'utf8');
const playerPatched = playerSource.replace("from 'three'", `from '${new URL('../vendor/three.module.js', import.meta.url).href}'`);
const playerModule = await import(`data:text/javascript;base64,${Buffer.from(playerPatched).toString('base64')}`);
const canvasHandlers = new Map();
const canvas = { addEventListener(name, fn) { const list = canvasHandlers.get(name) || []; list.push(fn); canvasHandlers.set(name, list); }, requestPointerLock() {} };
const shotGame = {
  THREE, scene: new THREE.Scene(), time: 0,
  renderer: { domElement: canvas },
  camera: new THREE.PerspectiveCamera(),
  world: { size: 640, heightAt: () => 0, collidersNear: () => [] },
  vehicle: { body: new THREE.Group(), speed: 0 },
  input: { down: () => false }, inventory: { meat: 0, hide: 0 },
  events: { on(name, fn) { const list = listeners.get(name) || []; list.push(fn); listeners.set(name, list); }, emit(name, data) { for (const fn of listeners.get(name) || []) fn(data); } },
};
shotGame.scene.add(shotGame.vehicle.body);
await wildlife.init(shotGame);
await playerModule.init(shotGame);
const gameDeer = shotGame.wildlife.animals[0];
shotGame.player.onFoot = true;
shotGame.player.position.set(gameDeer.position.x, 0, gameDeer.position.z + 5);
shotGame.player.model.updateMatrixWorld(true);
shotGame.camera.position.set(gameDeer.position.x, gameDeer.position.y + 1.15, gameDeer.position.z + 5);
shotGame.camera.getWorldDirection = out => out.set(0, 0, -1);
globalThis.document.pointerLockElement = canvas;
for (const fn of canvasHandlers.get('mousedown') || []) fn({ button: 2 });
for (const fn of canvasHandlers.get('mousedown') || []) fn({ button: 0 });
assert.equal(shotGame.player.ammo, 4, 'rifle trigger should spend one round');
assert.equal(gameDeer.health, 1, 'player ray should wound the deer through wildlife target API');
shotGame.player.cooldown = 0;
for (const fn of canvasHandlers.get('mousedown') || []) fn({ button: 0 });
assert.equal(gameDeer.state, 'dead', 'second player rifle hit should kill deer');
console.log('PASS player integration: aim/fire ray hits wildlife target and consumes ammo');

const hudSource = await readFile(new URL('../src/hud.js', import.meta.url), 'utf8');
const hudPatched = hudSource.replace("from 'three'", `from '${new URL('../vendor/three.module.js', import.meta.url).href}'`);
const hudModule = await import(`data:text/javascript;base64,${Buffer.from(hudPatched).toString('base64')}`);
const uiNodes = new Map();
const uiDocument = {
  createElement() { return { id: '', textContent: '', innerHTML: '', style: {}, querySelector(selector) { if (!uiNodes.has(selector)) uiNodes.set(selector, { textContent: '', innerHTML: '', style: {} }); return uiNodes.get(selector); } }; },
  body: { appendChild() {} },
};
globalThis.document = uiDocument;
const down = new Set();
const hudGame = {
  THREE, scene: new THREE.Scene(), time: 0,
  world: { heightAt: () => 0, cabins: [{ x: 42, z: -30, y: 0 }] },
  vehicle: { body: { position: new THREE.Vector3() }, speed: 0 },
  player: { onFoot: true, position: new THREE.Vector3(42, 0, -30), moving: false, running: false },
  inventory: { meat: 0, hide: 0 }, weather: { hour: 16, snow: .2, storm: 0 },
  input: { down: code => down.has(code) },
  events: { on() {}, emit() {} },
};
await hudModule.init(hudGame);
down.add('KeyE'); hudModule.update(hudGame, 1 / 60);
assert.equal(hudGame.objective.phase, 'return', 'E at the outpost should switch the mission to return');
down.clear(); hudGame.player.position.set(0, 0, 0); hudGame.time += 0.12; hudModule.update(hudGame, 1 / 60);
down.add('KeyE'); hudGame.time += 0.12; hudModule.update(hudGame, 1 / 60);
assert.equal(hudGame.objective.index, 1, 'E at camp should complete the relay leg and unlock the next mission while on foot');
console.log('PASS objective integration: on-foot outpost interaction and return-to-camp progression');

const interactionGame = {
  THREE, scene: new THREE.Scene(), time: 0,
  world: { heightAt: () => 0, cabins: [{ x: 54, z: -34, y: 0 }] },
  vehicle: { body: { position: new THREE.Vector3() }, speed: 0 },
  player: { onFoot: true, position: new THREE.Vector3(54, 0, -34), moving: false, running: false },
  inventory: { meat: 0, hide: 0 }, weather: { hour: 16, snow: .2, storm: 0 },
  input: { down: code => down.has(code) },
  events: { on() {}, emit() {} },
};
await hudModule.init(interactionGame);
await wildlife.init(interactionGame);
const carcassTarget = interactionGame.wildlife.animals[0];
carcassTarget.target.onHit(1, carcassTarget.target.center.clone(), new THREE.Vector3(1, 0, 0));
carcassTarget.target.onHit(1, carcassTarget.target.center.clone(), new THREE.Vector3(1, 0, 0));
interactionGame.player.position.copy(carcassTarget.position);
down.add('KeyE'); interactionGame.time += .016;
hudModule.update(interactionGame, .016); wildlife.update(interactionGame, .016);
assert.equal(interactionGame.inventory.meat, 3, 'E beside a carcass should harvest instead of activating the nearby mission');
assert.equal(interactionGame.objective.phase, 'outbound', 'carcass interaction must not also complete the radio objective');
down.clear(); interactionGame.time += .12; wildlife.update(interactionGame, .12); hudModule.update(interactionGame, .12);
interactionGame.player.position.copy(interactionGame.objective.target); down.add('KeyE'); interactionGame.time += .12;
hudModule.update(interactionGame, .12); wildlife.update(interactionGame, .12);
assert.equal(interactionGame.objective.phase, 'return', 'mission interaction should work after carcass collection');
console.log('PASS interaction priority: carcass loot and relay objective do not double-trigger');

const vehicleSource = await readFile(new URL('../src/vehicle.js', import.meta.url), 'utf8');
const pickupBytes = await readFile(new URL('../assets/models/pickup-truck-cc0.glb', import.meta.url));
assert.equal(pickupBytes.toString('ascii', 0, 4), 'glTF', 'replacement truck should be a valid binary glTF');
assert.equal(pickupBytes.readUInt32LE(4), 2, 'replacement truck should use glTF 2.0');
const vehiclePatched = vehicleSource
  .replace("from 'three'", `from '${new URL('../vendor/three.module.js', import.meta.url).href}'`)
  .replace("import { GLTFLoader } from './loaders/GLTFLoader.js';", 'class GLTFLoader { load() {} }');
const vehicleModule = await import(`data:text/javascript;base64,${Buffer.from(vehiclePatched).toString('base64')}`);
const carKeys = new Set();
const carGame = {
  THREE, scene: new THREE.Scene(), started: false, time: 0,
  world: { size: 640, heightAt: () => 0, normalAt: (x, z, out = new THREE.Vector3()) => out.set(0, 1, 0), collidersNear: () => [] },
  input: { down: code => carKeys.has(code) },
  events: { on() {}, emit() {} }, weather: { rutGrip: 1 },
};
await vehicleModule.init(carGame);
vehicleModule.update(carGame, 1 / 60);
carGame.started = true; carKeys.add('KeyW');
for (let i = 0; i < 300; i++) { carGame.time += 1 / 60; vehicleModule.update(carGame, 1 / 60); }
assert.ok(carGame.vehicle.body.position.z < -8, 'truck should move forward after five seconds of W');
assert.ok(carGame.vehicle.wheels.some(w => w.onGround), 'suspension wheels should make ground contact');
assert.ok(carGame.vehicle.speed > 2, 'truck should build forward speed');
console.log('PASS vehicle simulation: five seconds throttle advances and suspension stays grounded');


shotGame.started = true;
shotGame.player.onFoot = false;
shotGame.player.model.visible = false;
shotGame.vehicle.speed = 5;
for (const fn of globalHandlers.get('keydown') || []) fn({ code: 'KeyF', repeat: false });
assert.equal(shotGame.player.onFoot, false, 'F should refuse exit while truck is moving too fast');
shotGame.vehicle.speed = 0;
for (const fn of globalHandlers.get('keydown') || []) fn({ code: 'KeyF', repeat: false });
assert.equal(shotGame.player.onFoot, true, 'F should let the hunter step out when parked');
assert.equal(shotGame.focus, shotGame.player.model, 'camera focus should move to the hunter');
for (const fn of globalHandlers.get('keydown') || []) fn({ code: 'KeyF', repeat: false });
assert.equal(shotGame.player.onFoot, false, 'F beside the truck should let the hunter get back in');
assert.equal(shotGame.focus, shotGame.vehicle.body, 'camera focus should return to the truck');
console.log('PASS foot/vehicle loop: safe exit, re-entry and focus handoff');

const questGame = {
  THREE, scene: new THREE.Scene(), time: 0,
  world: { heightAt: () => 0, camp: { position: new THREE.Vector3(0, 0, 0) }, landmarks: { mast: new THREE.Vector3(10, 0, 0), wreck: new THREE.Vector3(20, 0, 0), stand: new THREE.Vector3(30, 0, 0) }, lake: { x: 40, z: 0, r: 38, level: 0 }, cabins: [{ x: 10, y: 0, z: 0 }, { x: 80, y: 0, z: 0 }] },
  vehicle: { body: { position: new THREE.Vector3() }, speed: 0 },
  player: { onFoot: true, position: new THREE.Vector3(), moving: false, running: false, reserve: 8 },
  inventory: { meat: 0, hide: 0 }, survival: { fuel: 60 }, weather: { hour: 16, snow: .2, storm: 0, daylight: 1 },
  input: { down: code => down.has(code) }, events: { handlers: new Map(), on(name, fn) { const a = this.handlers.get(name) || []; a.push(fn); this.handlers.set(name, a); }, emit(name, data) { for (const fn of this.handlers.get(name) || []) fn(data); } },
};
await hudModule.init(questGame);
function pressEAt(pos) { down.clear(); questGame.time += .12; questGame.player.position.copy(pos); hudModule.update(questGame, .12); down.add('KeyE'); questGame.time += .12; hudModule.update(questGame, .12); }
function releaseE() { down.clear(); questGame.time += .12; hudModule.update(questGame, .12); }
function finishMission(target) { pressEAt(target); releaseE(); const before = questGame.objective.index; pressEAt(questGame.world.camp.position); releaseE(); if (questGame.objective.index === before) { questGame.inventory.fuel = 0; pressEAt(questGame.world.camp.position); releaseE(); } }
finishMission(questGame.objective.target);
assert.equal(questGame.objective.index, 1, 'relay return should unlock the wreck mission');
const wreck = questGame.objective.target.clone();
pressEAt(wreck); releaseE();
assert.equal(questGame.objective.phase, 'outbound', 'wreck mission should require a fuel pickup while on foot');
questGame.inventory.fuel = 1;
pressEAt(wreck); releaseE(); pressEAt(questGame.world.camp.position); releaseE(); if (questGame.objective.index === 1) { questGame.inventory.fuel = 0; pressEAt(questGame.world.camp.position); releaseE(); }
assert.equal(questGame.objective.index, 2, 'salvage and return should unlock the hunting mission');
const stand = questGame.objective.target.clone();
pressEAt(stand); releaseE();
assert.equal(questGame.objective.phase, 'outbound', 'hunt objective should require a harvest before checking in');
questGame.inventory.meat = 1;
pressEAt(stand); releaseE(); pressEAt(questGame.world.camp.position); releaseE(); if (questGame.objective.index === 2) { pressEAt(questGame.world.camp.position); releaseE(); }
assert.equal(questGame.objective.index, 3, 'successful hunt should unlock the ice crossing');
finishMission(questGame.objective.target);
assert.equal(questGame.objective.index, 4, 'ice return should unlock night travel');
questGame.weather.daylight = 1;
pressEAt(questGame.objective.target); releaseE();
assert.equal(questGame.objective.phase, 'outbound', 'night cabin should reject an early daytime check-in');
questGame.weather.daylight = 0.1;
pressEAt(questGame.objective.target); releaseE(); pressEAt(questGame.world.camp.position); releaseE(); if (questGame.objective.index === 4) { pressEAt(questGame.world.camp.position); releaseE(); }
assert.equal(questGame.objective.phase, 'done', 'night return should complete the five-mission chain');
assert.ok(questGame.player.reserve >= 18, 'each mission should grant two reserve rounds');
questGame.events.emit('restoreObjective', { phase: 'return', index: 2, meatAtStart: 1, fuelAtStart: 1 });
assert.equal(questGame.objective.phase, 'return', 'save restore should resume the saved mission leg');
assert.equal(questGame.objective.index, 2, 'save restore should resume the saved mission index');
assert.equal(questGame.objective.meatAtStart, 1, 'save restore should preserve the hunting baseline');
assert.equal(questGame.objective.fuelAtStart, 1, 'save restore should preserve the salvage baseline');
console.log('PASS five-mission loop: salvage, hunt, ice and night gates, rewards, restore');

async function driveSpeedAtGrip(rutGrip) {
  const keys = new Set();
  const test = { THREE, scene: new THREE.Scene(), started: false, time: 0,
    world: { size: 640, heightAt: () => 0, normalAt: (x, z, out = new THREE.Vector3()) => out.set(0, 1, 0), collidersNear: () => [], onIce: () => false },
    input: { down: code => keys.has(code) }, events: { on() {}, emit() {} }, weather: { rutGrip } };
  await vehicleModule.init(test); vehicleModule.update(test, 1 / 60); test.started = true; keys.add('KeyW');
  for (let i = 0; i < 240; i++) vehicleModule.update(test, 1 / 60);
  return test.vehicle.speed;
}
const drySpeed = await driveSpeedAtGrip(1);
const stormSpeed = await driveSpeedAtGrip(.55);
assert.ok(stormSpeed < drySpeed, 'storm rutGrip should reduce traction and forward speed under sustained throttle');
console.log('PASS weather/vehicle interaction: storm rutGrip changes driving response');

class FakeParam { value = 0; setTargetAtTime(v) { this.value = v; } setValueAtTime(v) { this.value = v; } linearRampToValueAtTime(v) { this.value = v; } exponentialRampToValueAtTime(v) { this.value = v; } }
class FakeAudioNode { gain = new FakeParam(); frequency = new FakeParam(); threshold = new FakeParam(); ratio = new FakeParam(); delayTime = new FakeParam(); connect() {} start() {} stop() {} }
class FakeAudioContext {
  currentTime = 0; sampleRate = 8000; destination = new FakeAudioNode();
  createGain() { return new FakeAudioNode(); } createDynamicsCompressor() { return new FakeAudioNode(); }
  createConvolver() { return new FakeAudioNode(); } createDelay() { return new FakeAudioNode(); }
  createBiquadFilter() { return new FakeAudioNode(); } createOscillator() { return new FakeAudioNode(); }
  createBufferSource() { return new FakeAudioNode(); }
  createBuffer(channels, size) { const arrays = Array.from({ length: channels }, () => new Float32Array(size)); return { getChannelData: i => arrays[i] }; }
}
globalThis.AudioContext = FakeAudioContext;
const audioSource = await readFile(new URL('../src/audio.js', import.meta.url), 'utf8');
const audioPatched = audioSource.replace("from 'three'", `from '${new URL('../vendor/three.module.js', import.meta.url).href}'`);
const audioModule = await import(`data:text/javascript;base64,${Buffer.from(audioPatched).toString('base64')}`);
const audioEvents = { handlers: new Map(), on(name, fn) { const a = this.handlers.get(name) || []; a.push(fn); this.handlers.set(name, a); }, emit(name, data) { for (const fn of this.handlers.get(name) || []) fn(data); } };
const audioGame = { events: audioEvents, weather: { snow: .7, wind: new THREE.Vector3(4, 0, 1) }, vehicle: { speed: 4, throttle: .3, rpm: .5, wheels: [] }, player: { onFoot: true, position: new THREE.Vector3() }, world: { camp: { position: new THREE.Vector3() } }, wildlife: { animals: [] }, time: 0 };
await audioModule.init(audioGame); audioEvents.emit('start', {});
for (const name of ['step', 'shot', 'pickup', 'refuel', 'cook', 'playerHurt', 'exitVehicle', 'enterVehicle', 'night']) audioEvents.emit(name, { running: true, active: true, amount: 10 });
audioModule.update(audioGame, .016);
console.log('PASS audio event integration: start, engine, shot, step, camp/survival events');

const survivalSource = await readFile(new URL('../src/survival.js', import.meta.url), 'utf8');
const survivalPatched = survivalSource.replace("from 'three'", `from '${new URL('../vendor/three.module.js', import.meta.url).href}'`);
const survivalModule = await import(`data:text/javascript;base64,${Buffer.from(survivalPatched).toString('base64')}`);
const survivalGame = {
  THREE, scene: new THREE.Scene(), started: true, time: 0,
  world: { size: 640, cabins: [], landmarks: { wreck: new THREE.Vector3(100, 0, 70) }, heightAt: () => 0, normalAt: (x, z, out = new THREE.Vector3()) => out.set(0, 1, 0) },
  vehicle: { body: { position: new THREE.Vector3() }, throttle: 0, rpm: 0 }, player: { onFoot: true, position: new THREE.Vector3(), health: 100 },
  inventory: { meat: 0, hide: 0, fuel: 0 }, events: { on() {}, emit() {} },
};
await survivalModule.init(survivalGame);
const wreckCans = survivalGame.survival.cans.filter(c => c.mesh.position.distanceTo(survivalGame.world.landmarks.wreck) < 7);
assert.ok(wreckCans.length >= 2, 'wreck tutorial should always have two nearby fuel cans');
survivalGame.player.position.copy(wreckCans[0].mesh.position);
const survivalKey = (globalHandlers.get('keydown') || []).at(-1);
survivalKey({ code: 'KeyE', repeat: false });
assert.equal(survivalGame.inventory.fuel, 1, 'E at the wreck can should add carried fuel');
survivalKey({ code: 'KeyE', repeat: false });
assert.equal(survivalGame.inventory.fuel, 1, 'duplicate E in same game time should not pick a second can');
survivalGame.time += .2; survivalGame.player.position.set(0, 0, 0); survivalGame.survival.fuel = 50;
survivalKey({ code: 'KeyE', repeat: false });
assert.equal(survivalGame.inventory.fuel, 0, 'E at the truck should consume the carried can');
assert.equal(survivalGame.survival.fuel, 85, 'refuel should add 35 fuel');
console.log('PASS salvage/survival integration: guaranteed wreck cans, pickup, duplicate-input guard, refuel');

const saveSource = await readFile(new URL('../src/save.js', import.meta.url), 'utf8');
const savePatched = saveSource.replace("from 'three'", `from '${new URL('../vendor/three.module.js', import.meta.url).href}'`);
const saveModule = await import(`data:text/javascript;base64,${Buffer.from(savePatched).toString('base64')}`);
const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) || null, setItem: (key, value) => memory.set(key, value), removeItem: key => memory.delete(key) };
function makeSaveGame() {
  const handlers = new Map();
  const car = new THREE.Group();
  return { time: 42, started: false, vehicle: { body: car, velocity: new THREE.Vector3(), angVel: new THREE.Vector3(), reset() {} },
    world: { heightAt: () => 0 }, survival: { fuel: 60, health: 80, warmth: 45, cans: [], toast() {} },
    inventory: { meat: 3, hide: 1, fuel: 0 }, player: { health: 72, ammo: 3, reserve: 12 },
    objective: { phase: 'return', index: 2, meatAtStart: 2, fuelAtStart: 1 },
    events: { on(name, fn) { const a = handlers.get(name) || []; a.push(fn); handlers.set(name, a); }, emit(name, data) { for (const fn of handlers.get(name) || []) fn(data); } },
  };
}
globalThis.document.querySelector = () => null;
globalThis.document.getElementById = () => null;
const saveGame = makeSaveGame(); await saveModule.init(saveGame); saveGame.save();
const saved = JSON.parse(memory.get('sinir-bolgesi-save-v1'));
assert.equal(saved.objectiveIndex, 2, 'save should persist the quest index');
assert.equal(saved.objectiveMeatAtStart, 2, 'save should persist the hunt baseline');
assert.equal(saved.objectiveFuelAtStart, 1, 'save should persist the fuel baseline');
let restoredObjective;
const restoreGame = makeSaveGame(); restoreGame.events.on('restoreObjective', e => { restoredObjective = e; });
await saveModule.init(restoreGame); restoreGame.events.emit('start', {});
assert.equal(restoredObjective.index, 2, 'load should emit the saved quest index');
assert.equal(restoredObjective.meatAtStart, 2, 'load should emit the saved hunt baseline');
assert.equal(restoredObjective.fuelAtStart, 1, 'load should emit the saved fuel baseline');
console.log('PASS save integration: five-mission index and stage baselines persist/restore');
