import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Mtk from 'gi://Mtk';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {iconItem, iconRow, lazySubmenu, styleMenu} from './cascade.js';
import {clipboardHasFiles, paste, uniqueName} from './fileops.js';
import {hasProgram, openSettingsPanel, openTerminal, terminalFor} from './launch.js';
import {copyTemplate, listTemplates, makeFolder, templatesDir} from './templates.js';

const ICON_SIZES = [[96, () => _('Large Icons')], [64, () => _('Medium Icons')], [48, () => _('Small Icons')]];
const SORT_KEYS = [['name', () => _('Name')], ['size', () => _('Size')], ['type', () => _('Type')], ['modified', () => _('Date Modified')]];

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
        styleMenu(this.menu);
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
        this._fill();
        this.menu.open(true);
    }

    _add(menu, label, icon, action) {
        const item = iconItem(label, icon, () => this._run(action));
        menu.addMenuItem(item);
        return item;
    }

    _fill() {
        this.menu.removeAll();
        const settings = this._settings;
        const separator = () => this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const [pasteButton] = iconRow(this.menu, [
            {label: _('Paste'), icon: 'edit-paste-symbolic', action: () => this._run(() => paste(this._desktopDir))},
        ]);
        pasteButton.reactive = pasteButton.can_focus = false;
        clipboardHasFiles().then(has => (pasteButton.reactive = pasteButton.can_focus = has)).catch(() => {});
        separator();
        lazySubmenu(this.menu, _('View'), 'view-grid-symbolic', menu => this._fillView(menu));
        lazySubmenu(this.menu, _('Sort By'), 'view-sort-ascending-symbolic', menu => SORT_KEYS.forEach(([key, label]) =>
            choice(menu, label(), settings.get_string('sort-by') === key, RADIO,
                () => this._actions.sortBy(key))));
        this._add(this.menu, _('Refresh'), 'view-refresh-symbolic', () => this._actions.refresh());
        separator();
        lazySubmenu(this.menu, _('New'), 'list-add-symbolic', menu => this._fillNew(menu));
        separator();
        if (terminalFor(this._desktopDir))
            this._add(this.menu, _('Open in Terminal'), 'utilities-terminal-symbolic', () => openTerminal(this._desktopDir));
        this._add(this.menu, _('Open in Files'), 'system-file-manager-symbolic', () =>
            Gio.AppInfo.launch_default_for_uri(this._desktopDir.get_uri(), global.create_app_launch_context(0, -1)));
        separator();
        if (hasProgram('gnome-control-center')) {
            this._add(this.menu, _('Display Settings'), 'video-display-symbolic', () => openSettingsPanel('display'));
            this._add(this.menu, _('Change Background'), 'preferences-desktop-wallpaper-symbolic', () => openSettingsPanel('background'));
        }
        this._add(this.menu, _('Desktop Icons Settings'), 'emblem-system-symbolic', () => this._actions.openSettings());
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
        this._add(menu, _('Folder'), 'folder-new-symbolic', () => makeFolder(this._desktopDir, _('New Folder')));
        this._add(menu, _('Text Document'), 'text-x-generic-symbolic', () => this._desktopDir.get_child(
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
                this._add(menu, entry.label, 'text-x-generic-symbolic', () => copyTemplate(entry.file, this._desktopDir));
            }
        });
        addTemplates(templates, '');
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
