const MARGIN = 8;
const LABEL_HEIGHT = 40;
const compareNames = new Intl.Collator(undefined, {numeric: true}).compare;

export function cellSize(iconSize) {
    return {width: iconSize + 48, height: iconSize + LABEL_HEIGHT + 16};
}

export function rowsFor(height, cell) {
    return Math.max(1, Math.floor((height - 2 * MARGIN) / cell.height));
}

export function gridSize(width, height, cell) {
    return {cols: Math.max(1, Math.floor((width - 2 * MARGIN) / cell.width)), rows: rowsFor(height, cell)};
}

export function cellPosition([col, row], cell) {
    return {x: MARGIN + col * cell.width, y: MARGIN + row * cell.height};
}

export function cellAt(x, y, width, height, cell) {
    const {cols, rows} = gridSize(width, height, cell);
    const clamp = (v, max) => Math.min(max - 1, Math.max(0, Math.round(v)));
    return [clamp((x - MARGIN) / cell.width, cols), clamp((y - MARGIN) / cell.height, rows)];
}

export function placeIcons(names, saved, width, height, cell) {
    const {cols, rows} = gridSize(width, height, cell);
    const taken = new Set();
    const placed = new Map();
    const take = (name, [col, row]) => {
        taken.add(`${col},${row}`);
        placed.set(name, [col, row]);
    };
    names.forEach(name => {
        const pos = saved[name];
        if (pos && pos[0] < cols && pos[1] < rows && !taken.has(`${pos[0]},${pos[1]}`))
            take(name, pos);
    });
    let slot = 0;
    names.filter(name => !placed.has(name)).forEach(name => {
        while (slot < cols * rows && taken.has(`${Math.floor(slot / rows)},${slot % rows}`))
            slot++;
        if (slot < cols * rows)
            take(name, [Math.floor(slot / rows), slot % rows]);
    });
    return placed;
}

export function sortEntries(entries) {
    return [...entries].sort((a, b) =>
        Number(b.isDir) - Number(a.isDir) || compareNames(a.name, b.name));
}
