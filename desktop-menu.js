import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Mtk from 'gi://Mtk';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {clipboardHasFiles, paste, uniqueName} from './fileops.js';
import {hasProgram, openSettingsPanel, openTerminal, terminalFor} from './launch.js';
import {copyTemplate, listTemplates, makeFolder, templatesDir} from './templates.js';

const ICON_SIZES = [[96, () => _('Large Icons')], [64, () => _('Medium Icons')], [48, () => _('Small Icons')]];
const SORT_KEYS = [['name', () => _('Name')], ['size', () => _('Size')], ['type', () => _('Type')], ['modified', () => _('Date Modified')]];

export function lazySubmenu(parent, label, fill) {
    const item = new PopupMenu.PopupSubMenuMenuItem(label);
    const open = item.menu.open;
    item.menu.open = function (params) {
        if (this.isEmpty())
            fill(this);
        return open.call(this, params);
    };
    parent.addMenuItem(item);
    return item;
}

const RADIO = [PopupMenu.Ornament.DOT, PopupMenu.Ornament.NO_DOT];
const CHECK = [PopupMenu.Ornament.CHECK, PopupMenu.Ornament.NONE];

const choice = (menu, label, on, ornaments, action) =>
    menu.addAction(label, action).setOrnament(ornaments[on ? 0 : 1]);

export class DesktopMenu {
    constructor(desktopDir, settings, actions) {
        this._desktopDir = desktopDir;
        this._settings = settings;
        this._actions = actions;
        this._anchor = new St.Widget({width: 1, height: 1, opacity: 0});
        Main.uiGroup.add_child(this._anchor);
        this.menu = new PopupMenu.PopupMenu(this._anchor, 0, St.Side.TOP);
        this.menu.actor.add_style_class_name('desktop-icons-lite-menu');
        Main.uiGroup.add_child(this.menu.actor);
        this.menu.actor.hide();
        this._manager = new PopupMenu.PopupMenuManager(this._anchor);
        this._manager.addMenu(this.menu);
    }

    open(x, y) {
        this._anchor.set_position(x, y);
        const monitor = global.display.get_monitor_index_for_rect(new Mtk.Rectangle({x, y, width: 1, height: 1}));
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor);
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        this.menu.actor.style = `max-height: ${Math.round(area.height / scale)}px;`;
        this._click = y;
        this._area = area;
        this._fill();
        this.menu.open(true);
    }

    _add(menu, label, action) {
        return menu.addAction(label, () => this._run(action));
    }

    _submenu(label, fill) {
        const item = lazySubmenu(this.menu, label, fill);
        item.menu.connect('open-state-changed', (menu, open) => open && this._fit(menu));
        return item;
    }

    _fill() {
        this.menu.removeAll();
        const settings = this._settings;
        const separator = () => this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._submenu(_('View'), menu => this._fillView(menu));
        this._submenu(_('Sort By'), menu => SORT_KEYS.forEach(([key, label]) =>
            choice(menu, label(), settings.get_string('sort-by') === key, RADIO,
                () => this._actions.sortBy(key))));
        this._add(this.menu, _('Refresh'), () => this._actions.refresh());
        separator();
        const pasteItem = this._add(this.menu, _('Paste'), () => paste(this._desktopDir));
        pasteItem.sensitive = false;
        clipboardHasFiles().then(has => (pasteItem.sensitive = has)).catch(() => {});
        separator();
        this._submenu(_('New'), menu => this._fillNew(menu));
        separator();
        if (terminalFor(this._desktopDir))
            this._add(this.menu, _('Open in Terminal'), () => openTerminal(this._desktopDir));
        this._add(this.menu, _('Open in Files'), () =>
            Gio.AppInfo.launch_default_for_uri(this._desktopDir.get_uri(), global.create_app_launch_context(0, -1)));
        separator();
        if (hasProgram('gnome-control-center')) {
            this._add(this.menu, _('Display Settings'), () => openSettingsPanel('display'));
            this._add(this.menu, _('Change Background'), () => openSettingsPanel('background'));
        }
        this._add(this.menu, _('Desktop Icons Settings'), () => this._actions.openSettings());
    }

    _fillView(menu) {
        const settings = this._settings;
        const size = settings.get_uint('icon-size');
        ICON_SIZES.forEach(([px, label]) =>
            choice(menu, label(), size === px, RADIO, () => settings.set_uint('icon-size', px)));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        [['auto-arrange', _('Auto Arrange Icons')], ['show-icons', _('Show Desktop Icons')]].forEach(([key, label]) =>
            choice(menu, label, settings.get_boolean(key), CHECK,
                () => settings.set_boolean(key, !settings.get_boolean(key))));
    }

    _fillNew(menu) {
        this._add(menu, _('Folder'), () => makeFolder(this._desktopDir, _('New Folder')));
        this._add(menu, _('Text Document'), () => this._desktopDir.get_child(
            uniqueName(this._desktopDir, `${_('New Text Document')}.txt`)).create(Gio.FileCreateFlags.NONE, null).close(null));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const dir = templatesDir();
        const templates = dir ? listTemplates(dir) : [];
        if (!templates.length)
            menu.addMenuItem(new PopupMenu.PopupMenuItem(_('No templates'), {reactive: false}));
        const addTemplates = (entries, prefix) => entries.forEach(entry => {
            if (entry.children) {
                if (entry.children.some(child => !child.children))
                    menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(prefix + entry.name));
                addTemplates(entry.children, `${prefix}${entry.name} / `);
            } else {
                this._add(menu, entry.label, () => copyTemplate(entry.file, this._desktopDir));
            }
        });
        addTemplates(templates, '');
    }

    _fit(subMenu) {
        const [, menuHeight] = this.menu.actor.get_preferred_height(-1);
        const [, subHeight] = subMenu.actor.get_preferred_height(-1);
        const height = Math.min(menuHeight + subHeight, this._area.height);
        const gap = this.menu.actor.get_theme_node().get_length('-boxpointer-gap');
        const bottom = this._area.y + this._area.height;
        const y = Math.min(this._click, bottom - height - gap - this._anchor.height - 1);
        if (y !== this._anchor.y) {
            const id = this._anchor.connect('notify::allocation', () => {
                this._anchor.disconnect(id);
                this.menu.actor.queue_relayout();
            });
            this._anchor.y = y;
        }
        this.menu.actor.queue_relayout();
    }

    async _run(action) {
        try {
            await action();
        } catch (e) {
            Main.notifyError(_('Desktop Icons Lite'), e.message);
        }
    }

    destroy() {
        this.menu.destroy();
        this._anchor.destroy();
    }
}

export function isMenuPress(event) {
    return event.get_button() === Clutter.BUTTON_SECONDARY;
}

export function desktopDir() {
    return Gio.File.new_for_path(GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP) ?? GLib.get_home_dir());
}
