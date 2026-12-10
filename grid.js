import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import {DesktopIcon} from './icon.js';
import {cellAt, cellPosition, cellSize, overlaps, placeIcons, sortEntries} from './layout.js';
import {loadPositions, savePositions} from './positions.js';
import {SpecialIcon, TRASH, specialItems} from './special.js';

const ATTRIBUTES = 'standard::name,standard::display-name,standard::icon,standard::type,standard::is-hidden,standard::is-backup,standard::size,standard::fast-content-type,time::modified';
const CONTENT_ONLY_EVENTS = new Set([Gio.FileMonitorEvent.CHANGED, Gio.FileMonitorEvent.ATTRIBUTE_CHANGED]);
const REFRESH_DELAY_MS = 200;
const REFRESH_MAX_WAIT_US = 500 * 1000;

const entryFor = info => ({
    name: info.get_display_name(),
    isDir: info.get_file_type() === Gio.FileType.DIRECTORY,
    size: info.get_size(),
    type: info.get_attribute_string('standard::fast-content-type') ?? '',
    modified: info.get_attribute_uint64('time::modified'),
    info,
});

export class DesktopGrid {
    constructor(layer, settings) {
        this.layer = layer;
        this._settings = settings;
        this._icons = [];
        this._dir = Gio.File.new_for_path(GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP) ?? GLib.get_home_dir());
        this._monitor = this._dir.monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._monitor.connect('changed', (_monitor, _file, _other, event) => {
            if (!CONTENT_ONLY_EVENTS.has(event))
                this._queueRefresh();
        });
        const refreshIfShown = key => () => settings.get_boolean(key) && this._queueRefresh();
        this._trashMonitor = TRASH.monitor_directory(Gio.FileMonitorFlags.NONE, null);
        this._trashMonitor.connect('changed', refreshIfShown('show-trash'));
        this._volumes = Gio.VolumeMonitor.get();
        this._volumeIds = ['mount-added', 'mount-removed', 'mount-changed']
            .map(signal => this._volumes.connect(signal, refreshIfShown('show-mounts')));
        this._settingIds = ['icon-size', 'show-home', 'show-trash', 'show-mounts', 'show-icons', 'auto-arrange', 'sort-by']
            .map(key => settings.connect(`changed::${key}`, () => this._queueRefresh()));
        layer._delegate = this;
        layer.connect('button-press-event', (_actor, event) => {
            if (global.stage.get_event_actor(event) !== layer)
                return Clutter.EVENT_PROPAGATE;
            this.onBackgroundPress?.(event);
            const add = event.get_state() & Clutter.ModifierType.CONTROL_MASK;
            if (!add)
                this._select(null);
            if (event.get_button() === Clutter.BUTTON_PRIMARY)
                this._startRubberBand(event, add);
            return Clutter.EVENT_PROPAGATE;
        });
        this.refresh();
    }

    _queueRefresh() {
        this._queuedAt ??= GLib.get_monotonic_time();
        if (this._refreshId) {
            if (GLib.get_monotonic_time() - this._queuedAt > REFRESH_MAX_WAIT_US)
                return;
            GLib.source_remove(this._refreshId);
        }
        this._refreshId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, REFRESH_DELAY_MS, () => {
            this._refreshId = 0;
            this._queuedAt = null;
            this.refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    refresh() {
        let children = [];
        const shown = this._settings.get_boolean('show-icons');
        try {
            const en = this._dir.enumerate_children(ATTRIBUTES, Gio.FileQueryInfoFlags.NONE, null);
            for (let info; (info = en.next_file(null));) {
                if (shown && !info.get_is_hidden() && !info.get_is_backup())
                    children.push(entryFor(info));
            }
            en.close(null);
        } catch (e) {
            console.warn(`desktop-icons-lite: ${e.message}`);
        }
        const size = this._settings.get_uint('icon-size');
        if (size !== this._size)
            this._icons.forEach(icon => icon.destroy());
        const reusable = new Map(size === this._size ? this._icons.map(icon => [icon.key, icon]) : []);
        this._size = size;
        const cell = cellSize(size);
        this._cell = cell;
        const entries = shown ? [
            ...specialItems(this._settings, this._volumes).map(item => ({key: item.key, info: item.info, item,
                make: () => new SpecialIcon(item, size, cell)})),
            ...sortEntries(children, this._settings.get_string('sort-by')).map(({info}) => ({key: info.get_name(), info,
                make: () => new DesktopIcon(this._dir.get_child(info.get_name()), info, size, cell)})),
        ] : [];
        const saved = this._settings.get_boolean('auto-arrange') ? {} : loadPositions(this._settings);
        const cells = placeIcons(entries.map(e => e.key), saved, this.layer, cell);
        this._icons = entries.filter(({key}) => cells.has(key)).map(entry => {
            const icon = this._reuseOrMake(entry, reusable);
            const pos = cellPosition(cells.get(entry.key), cell);
            icon.set_position(pos.x, pos.y);
            icon.cell = cells.get(entry.key);
            return icon;
        });
        reusable.forEach(icon => icon.destroy());
        if (this._icons.some((icon, index) => this.layer.get_child_at_index(index) !== icon))
            this._icons.forEach(icon => this.layer.set_child_above_sibling(icon, null));
    }

    _reuseOrMake({key, info, item, make}, reusable) {
        const old = reusable.get(key);
        reusable.delete(key);
        if (old?.shows(info, item))
            return old;
        old?.destroy();
        const icon = make();
        icon.key = key;
        icon.connect('selected', () => this._select(icon));
        this.layer.add_child(icon);
        return icon;
    }

    _canDrop(source) {
        return this._icons.includes(source) && !this._settings.get_boolean('auto-arrange');
    }

    handleDragOver(source) {
        return this._canDrop(source) ? DND.DragMotionResult.MOVE_DROP : DND.DragMotionResult.NO_DROP;
    }

    acceptDrop(source, dragActor) {
        if (!this._canDrop(source))
            return false;
        const [, x, y] = this.layer.transform_stage_point(...dragActor.get_transformed_position());
        const [col, row] = cellAt({x, y}, this.layer, this._cell);
        const [dc, dr] = [col - source.cell[0], row - source.cell[1]];
        const moved = source.draggedIcons();
        const positions = Object.fromEntries(this._icons.map(icon => [icon.key, icon.cell]));
        const targets = new Map(moved.map(icon => [icon, cellAt(
            cellPosition([icon.cell[0] + dc, icon.cell[1] + dr], this._cell), this.layer, this._cell)]));
        const used = new Set([...targets.values()].map(c => `${c}`));
        this._icons.forEach(icon => {
            if (!targets.has(icon) && used.has(`${icon.cell}`))
                delete positions[icon.key];
        });
        targets.forEach((c, icon) => (positions[icon.key] = c));
        savePositions(this._settings, positions);
        this._queueRefresh();
        return true;
    }

    _select(target) {
        this._icons.forEach(icon => (icon.selected = icon === target));
    }

    sortBy(key) {
        savePositions(this._settings, {});
        this._settings.set_string('sort-by', key);
        this._queueRefresh();
    }

    _startRubberBand(event, add) {
        this._endRubberBand?.();
        const point = e => this.layer.transform_stage_point(...e.get_coords()).slice(1);
        const [x0, y0] = point(event);
        const kept = new Set(add ? this._icons.filter(icon => icon.selected) : []);
        const band = new St.Widget({style_class: 'desktop-rubber-band', visible: false});
        this.layer.add_child(band);
        const grab = global.stage.grab(this.layer);
        const update = e => {
            const [x, y] = point(e);
            const box = {x: Math.min(x0, x), y: Math.min(y0, y), width: Math.abs(x - x0), height: Math.abs(y - y0)};
            band.set_position(box.x, box.y);
            band.set_size(box.width, box.height);
            band.show();
            this._icons.forEach(icon => (icon.selected = kept.has(icon) ||
                overlaps(box, {x: icon.x, y: icon.y, width: icon.width, height: icon.height})));
        };
        const ids = [
            this.layer.connect('captured-event', (_actor, e) => {
                if ([Clutter.EventType.BUTTON_PRESS, Clutter.EventType.KEY_PRESS].includes(e.type()))
                    this._endRubberBand();
                return Clutter.EVENT_PROPAGATE;
            }),
            this.layer.connect('motion-event', (_actor, e) => {
                if (e.get_state() & Clutter.ModifierType.BUTTON1_MASK)
                    update(e);
                else
                    this._endRubberBand();
                return Clutter.EVENT_STOP;
            }),
            this.layer.connect('button-release-event', (_actor, e) => {
                if (e.get_button() === Clutter.BUTTON_PRIMARY)
                    this._endRubberBand();
                return Clutter.EVENT_STOP;
            }),
        ];
        this._endRubberBand = () => {
            this._endRubberBand = null;
            ids.forEach(id => this.layer.disconnect(id));
            grab.dismiss();
            band.destroy();
        };
    }

    destroy() {
        this._endRubberBand?.();
        if (this._refreshId)
            GLib.source_remove(this._refreshId);
        this._settingIds.forEach(id => this._settings.disconnect(id));
        this._volumeIds.forEach(id => this._volumes.disconnect(id));
        this._monitor.cancel();
        this._trashMonitor.cancel();
        this._icons = [];
    }
}
