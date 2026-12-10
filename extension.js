import St from 'gi://St';
import {DesktopGrid} from './grid.js';
import {closeAll} from './icon-menu.js';
import {DesktopMenu, desktopDir, isMenuPress} from './desktop-menu.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

export default class DesktopIconsLite extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._layers = [];
        this._grids = [];
        this._menu = new DesktopMenu(desktopDir(), this._settings, {
            openSettings: () => this.openPreferences(),
            refresh: () => this._grids[0]?.refresh(),
            sortBy: key => this._grids[0]?.sortBy(key),
        });
        this._workareasId = global.display.connect('workareas-changed', () => this._build());
        this._monitorsId = Main.layoutManager.connect('monitors-changed', () => this._build());
        this._restackedId = global.display.connect('restacked', () => this._lower());
        this._build();
    }

    disable() {
        closeAll();
        global.display.disconnect(this._workareasId);
        global.display.disconnect(this._restackedId);
        Main.layoutManager.disconnect(this._monitorsId);
        this._clear();
        this._menu.destroy();
        this._menu = null;
        this._layers = null;
        this._grids = null;
        this._settings = null;
    }

    _build() {
        this._clear();
        Main.layoutManager.monitors.forEach((_monitor, index) => {
            const area = Main.layoutManager.getWorkAreaForMonitor(index);
            const layer = new St.Widget({
                name: `desktop-icons-lite-${index}`,
                reactive: true,
                x: area.x,
                y: area.y,
                width: area.width,
                height: area.height,
            });
            global.window_group.insert_child_above(layer, Main.layoutManager._backgroundGroup);
            this._layers.push(layer);
            if (index !== Main.layoutManager.primaryIndex)
                return;
            const grid = new DesktopGrid(layer, this._settings);
            grid.onBackgroundPress = event => {
                if (isMenuPress(event))
                    this._menu.open(...event.get_coords());
            };
            this._grids.push(grid);
        });
    }

    _lower() {
        this._layers.forEach(layer =>
            global.window_group.set_child_above_sibling(layer, Main.layoutManager._backgroundGroup));
    }

    _clear() {
        this._grids.forEach(grid => grid.destroy());
        this._grids = [];
        this._layers.forEach(layer => layer.destroy());
        this._layers = [];
    }
}
