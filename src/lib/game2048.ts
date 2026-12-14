import type { Game } from './types';

const SIZE = 4;

export function emptyGrid(): number[] {
  return Array.from({ length: SIZE * SIZE }, () => 0);
}

function addTile(grid: number[]): void {
  const empty = grid.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
  if (!empty.length) return;
  const at = empty[Math.floor(Math.random() * empty.length)];
  grid[at] = Math.random() < 0.9 ? 2 : 4;
}

export function newGame(): Game {
  const grid = emptyGrid();
  addTile(grid);
  addTile(grid);
  return { grid, score: 0, over: false, won: false };
}

export type Dir = 'up' | 'down' | 'left' | 'right';

function lineIndexes(dir: Dir, line: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < SIZE; i++) {
    if (dir === 'left') out.push(line * SIZE + i);
    if (dir === 'right') out.push(line * SIZE + (SIZE - 1 - i));
    if (dir === 'up') out.push(i * SIZE + line);
    if (dir === 'down') out.push((SIZE - 1 - i) * SIZE + line);
  }
  return out;
}

/** Move one direction. Returns the new game and whether anything moved. */
export function move(game: Game, dir: Dir): { game: Game; moved: boolean } {
  const grid = game.grid.slice();
  let gained = 0;
  let moved = false;

  for (let line = 0; line < SIZE; line++) {
    const idx = lineIndexes(dir, line);
    const values = idx.map((i) => grid[i]).filter((v) => v !== 0);
    const merged: number[] = [];
    for (let i = 0; i < values.length; i++) {
      if (i + 1 < values.length && values[i] === values[i + 1]) {
        const sum = values[i] * 2;
        merged.push(sum);
        gained += sum;
        i++;
      } else {
        merged.push(values[i]);
      }
    }
    while (merged.length < SIZE) merged.push(0);
    idx.forEach((cell, i) => {
      if (grid[cell] !== merged[i]) moved = true;
      grid[cell] = merged[i];
    });
  }

  const won = game.won || grid.some((v) => v >= 2048);
  if (moved) addTile(grid);
  const over =
    !grid.some((v) => v === 0) &&
    !grid.some((v, i) => {
      const r = Math.floor(i / SIZE);
      const c = i % SIZE;
      return (
        (c + 1 < SIZE && grid[i + 1] === v) ||
        (r + 1 < SIZE && grid[i + SIZE] === v)
      );
    });

  return { game: { grid, score: game.score + gained, over, won }, moved };
}

export function dirFromCommand(text: string): Dir | null {
  const t = text.toLowerCase();
  if (/\b(up|north|top)\b/.test(t)) return 'up';
  if (/\b(down|south|bottom)\b/.test(t)) return 'down';
  if (/\b(left|west)\b/.test(t)) return 'left';
  if (/\b(right|east)\b/.test(t)) return 'right';
  return null;
}
