import {cellAt, cellPosition, cellSize, gridSize, overlaps, placeIcons, rowsFor, sortEntries} from '../layout.js';
import {exit} from 'system';

let failed = 0;
const eq = (got, want, name) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
        failed++;
        print(`FAIL ${name}: ${JSON.stringify(got)} != ${JSON.stringify(want)}`);
    }
};

const cell = cellSize(64);
const screen = {width: 1280, height: 800};
eq(cell, {width: 112, height: 120}, 'cell size');
eq(rowsFor(screen.height, cell), 6, 'rows');
eq(rowsFor(50, cell), 1, 'rows at least one');
eq(gridSize(screen, cell), {cols: 11, rows: 6}, 'grid size');
eq(cellPosition([1, 2], cell), {x: 120, y: 248}, 'cell position');
eq(cellAt({x: 170, y: 200}, screen, cell), [1, 2], 'snap to nearest cell');
eq(cellAt({x: -50, y: 5000}, screen, cell), [0, 5], 'snap clamped to grid');
const order = (names, saved) => [...placeIcons(names, saved, screen, cell)];
eq(order(['a', 'b', 'c'], {}), [['a', [0, 0]], ['b', [0, 1]], ['c', [0, 2]]], 'unsaved fill column order');
eq(order(['a', 'b'], {b: [0, 0]}), [['b', [0, 0]], ['a', [0, 1]]], 'saved cell kept, others skip it');
eq(order(['a', 'b'], {a: [3, 3], b: [3, 3]}), [['a', [3, 3]], ['b', [0, 0]]], 'collision falls back to free slot');
eq(order(['a'], {a: [40, 0]}), [['a', [0, 0]]], 'out of grid ignored');
eq(sortEntries([{name: 'b', isDir: false}, {name: 'a', isDir: false}, {name: 'z', isDir: true}]).map(e => e.name),
    ['z', 'a', 'b'], 'folders first then name');

const many = Array.from({length: 150}, (_, i) => `many${i}`);
const full = placeIcons(many, {}, screen, cell);
const {cols, rows} = gridSize(screen, cell);
eq(full.size, cols * rows, 'overflow capped to grid');
eq([...full.values()].every(([c, r]) => cellPosition([c, r], cell).x + cell.width <= screen.width && r < rows), true, 'all inside area');
eq(sortEntries([{name: 'many10', isDir: false}, {name: 'many2', isDir: false}]).map(e => e.name), ['many2', 'many10'], 'natural sort');
const files = [
    {name: 'b', isDir: false, size: 10, type: 'text/plain', modified: 5},
    {name: 'a', isDir: false, size: 30, type: 'image/png', modified: 9},
    {name: 'c', isDir: false, size: 10, type: 'application/pdf', modified: 1},
    {name: 'z', isDir: true, size: 0, type: 'inode/directory', modified: 0},
];
const by = key => sortEntries(files, key).map(e => e.name);
eq(by('size'), ['z', 'b', 'c', 'a'], 'sort by size then name');
eq(by('type'), ['z', 'c', 'a', 'b'], 'sort by type');
eq(by('modified'), ['z', 'a', 'b', 'c'], 'sort by date, newest first');
eq(by('bogus'), ['z', 'a', 'b', 'c'], 'unknown key sorts by name');
eq(overlaps({x: 0, y: 0, width: 10, height: 10}, {x: 9, y: 9, width: 5, height: 5}), true, 'rects overlap');
eq(overlaps({x: 0, y: 0, width: 10, height: 10}, {x: 10, y: 0, width: 5, height: 5}), false, 'touching rects do not overlap');

print(failed ? `${failed} failed` : 'all passed');
exit(failed ? 1 : 0);
