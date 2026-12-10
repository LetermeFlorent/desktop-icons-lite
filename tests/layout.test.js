import {cellAt, cellPosition, cellSize, gridSize, placeIcons, rowsFor, sortEntries} from '../layout.js';
import {exit} from 'system';

let failed = 0;
const eq = (got, want, name) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
        failed++;
        print(`FAIL ${name}: ${JSON.stringify(got)} != ${JSON.stringify(want)}`);
    }
};

const cell = cellSize(64);
eq(cell, {width: 112, height: 120}, 'cell size');
eq(rowsFor(800, cell), 6, 'rows');
eq(rowsFor(50, cell), 1, 'rows at least one');
eq(gridSize(1280, 800, cell), {cols: 11, rows: 6}, 'grid size');
eq(cellPosition([1, 2], cell), {x: 120, y: 248}, 'cell position');
eq(cellAt(170, 200, 1280, 800, cell), [1, 2], 'snap to nearest cell');
eq(cellAt(-50, 5000, 1280, 800, cell), [0, 5], 'snap clamped to grid');
const order = (names, saved) => [...placeIcons(names, saved, 1280, 800, cell)];
eq(order(['a', 'b', 'c'], {}), [['a', [0, 0]], ['b', [0, 1]], ['c', [0, 2]]], 'unsaved fill column order');
eq(order(['a', 'b'], {b: [0, 0]}), [['b', [0, 0]], ['a', [0, 1]]], 'saved cell kept, others skip it');
eq(order(['a', 'b'], {a: [3, 3], b: [3, 3]}), [['a', [3, 3]], ['b', [0, 0]]], 'collision falls back to free slot');
eq(order(['a'], {a: [40, 0]}), [['a', [0, 0]]], 'out of grid ignored');
eq(sortEntries([{name: 'b', isDir: false}, {name: 'a', isDir: false}, {name: 'z', isDir: true}]).map(e => e.name),
    ['z', 'a', 'b'], 'folders first then name');

const many = Array.from({length: 150}, (_, i) => `many${i}`);
const full = placeIcons(many, {}, 1280, 800, cell);
const {cols, rows} = gridSize(1280, 800, cell);
eq(full.size, cols * rows, 'overflow capped to grid');
eq([...full.values()].every(([c, r]) => cellPosition([c, r], cell).x + cell.width <= 1280 && r < rows), true, 'all inside area');
eq(sortEntries([{name: 'many10', isDir: false}, {name: 'many2', isDir: false}]).map(e => e.name), ['many2', 'many10'], 'natural sort');

print(failed ? `${failed} failed` : 'all passed');
exit(failed ? 1 : 0);
