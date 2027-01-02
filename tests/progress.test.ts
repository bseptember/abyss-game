// Unlocking and saving.  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../src/progress.ts';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
};

test('a new player has one level and one craft', () => {
  const p = P.loadProgress(store());
  assert.deepEqual(P.LEVELS.filter((l) => P.levelUnlocked(p, l.id)).map((l) => l.id), ['shaft']);
  assert.deepEqual(P.SKINS.filter((s) => P.skinUnlocked(p, s.id)).map((s) => s.id), ['lamp']);
  assert.equal(P.levelLock(p, 'caves'), 'Reach 500 m in The Shaft (best 0 m)');
  assert.equal(P.levelLock(p, 'brass'), 'Opens after Glow Caves');
});

test('at least four new levels and six new craft', () => {
  assert.ok(P.LEVELS.length >= 5);
  assert.ok(P.SKINS.length >= 7);
  assert.equal(new Set(P.SKINS.map((s) => s.id)).size, P.SKINS.length);
});

test('levels open in order, by depth reached in the one before', () => {
  const p = P.blank();
  assert.equal(P.recordRun(p, { level: 'shaft', depth: 499, score: 12, near: 0 }).levels.length, 0);
  assert.deepEqual(P.recordRun(p, { level: 'shaft', depth: 500, score: 13, near: 0 }).levels.map((l) => l.id), ['caves']);
  assert.ok(!P.levelUnlocked(p, 'brass'));
  P.recordRun(p, { level: 'shaft', depth: 5000, score: 160, near: 0 });
  assert.ok(!P.levelUnlocked(p, 'brass'), 'depth in the first level does not open the third');
  P.recordRun(p, { level: 'caves', depth: 600, score: 16, near: 0 });
  P.recordRun(p, { level: 'brass', depth: 700, score: 19, near: 0 });
  P.recordRun(p, { level: 'glacier', depth: 800, score: 22, near: 0 });
  assert.ok(P.LEVELS.every((l) => P.levelUnlocked(p, l.id)));
});

test('the title names one goal: the next level, or else the best score', () => {
  const p = P.blank(), html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(P.goalLine(p), 'Reach 500 m to open Glow Caves.');
  assert.ok(html.includes(`id="goal">${P.goalLine(p)}<`), 'the page says the same before the script is there');
  P.recordRun(p, { level: 'shaft', depth: 500, score: 13, near: 0 });
  assert.equal(P.goalLine(p), 'Beat your best: 13 gates.');
  p.level = 'caves';
  assert.equal(P.goalLine(p), 'Reach 600 m to open The Brassworks.');
  p.level = 'reactor';
  assert.equal(P.goalLine(p), 'Pass as many gates as you can.');
  P.recordRun(p, { level: 'reactor', depth: 130, score: 1, near: 0 });
  assert.equal(P.goalLine(p), 'Beat your best: 1 gate.');
});

test('each craft opens by its own count, once', () => {
  const p = P.blank();
  const open = (r: Partial<P.Run>) => P.recordRun(p, { level: 'shaft', depth: 0, score: 0, near: 0, ...r }).skins.map((s) => s.id);
  assert.deepEqual(open({ depth: 500, score: 13 }), ['dart']);
  assert.deepEqual(open({ depth: 500 }), []);
  assert.deepEqual(open({ score: 90 }), ['moth']);
  assert.deepEqual(open({ depth: 1000 }), ['manta']);
  assert.deepEqual(open({ near: 30 }), ['gyro']);
  assert.deepEqual(open({ depth: 2000 }), ['saucer']);
  assert.deepEqual(open({ depth: 2000 }), ['bird']);
  assert.ok(P.SKINS.every((s) => P.skinUnlocked(p, s.id)));
});

test('best depth is kept per level and only ever rises', () => {
  const s = store(), p = P.loadProgress(s);
  P.recordRun(p, { level: 'shaft', depth: 900.7, score: 25, near: 2 });
  P.recordRun(p, { level: 'caves', depth: 300, score: 6, near: 1 });
  P.recordRun(p, { level: 'shaft', depth: 200, score: 2, near: 0 });
  p.level = 'caves';
  p.skin = 'dart';
  P.saveProgress(s, p);
  const q = P.loadProgress(s);
  assert.deepEqual(q.depth, { shaft: 900, caves: 300 });
  assert.deepEqual(q.score, { shaft: 25, caves: 6 });
  assert.deepEqual(q.total, { gates: 33, depth: 1400, near: 3, runs: 3 });
  assert.equal(q.level, 'caves');
  assert.equal(q.skin, 'dart');
});

test('a player from before keeps the best score and Top 10, and gets credit for them', () => {
  const board = JSON.stringify([{ id: 'a', score: 30, depth: 1012, date: '1/1/2026' }, { id: 'b', score: 4, depth: 220, date: '1/1/2026' }]);
  const s = store({ 'abyss-best': '30', 'abyss-leaderboard': board, 'abyss-muted': '1' });
  const p = P.loadProgress(s);
  assert.equal(p.depth.shaft, 1012);
  assert.equal(p.score.shaft, 30);
  assert.ok(P.levelUnlocked(p, 'caves'));
  assert.ok(P.skinUnlocked(p, 'manta'));
  assert.equal(p.total.gates, 34);
  P.saveProgress(s, p);
  assert.equal(s.m.get('abyss-best'), '30');
  assert.equal(s.m.get('abyss-leaderboard'), board);
  assert.equal(s.m.get('abyss-muted'), '1');
  assert.equal(P.boardKey('shaft'), 'abyss-leaderboard');
  assert.notEqual(P.boardKey('caves'), 'abyss-leaderboard');
});

test('damaged or locked choices fall back safely', () => {
  assert.equal(P.loadProgress(store({ 'abyss-progress': '{nonsense' })).level, 'shaft');
  const p = P.loadProgress(store({ 'abyss-progress': JSON.stringify({ level: 'reactor', skin: 'saucer', depth: { shaft: -4 } }) }));
  assert.equal(p.level, 'shaft');
  assert.equal(p.skin, 'lamp');
  assert.deepEqual(p.depth, {});
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(P.loadProgress(broken).level, 'shaft');
  P.saveProgress(broken, P.blank());
});
