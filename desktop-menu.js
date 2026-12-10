import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Mtk from 'gi://Mtk';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {clipboardHasFiles, paste} from './fileops.js';
import {copyTemplate, listTemplates, makeFolder, templatesDir} from './templates.js';

export class DesktopMenu {
    constructor(desktopDir, openSettings) {
        this._desktopDir = desktopDir;
        this._openSettings = openSettings;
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

    _fill() {
        this.menu.removeAll();
        const add = (menu, label, action) => menu.addAction(label, () => this._run(action));

        const newItem = new PopupMenu.PopupSubMenuMenuItem(_('New'));
        this.newMenu = newItem.menu;
        this.menu.addMenuItem(newItem);
        newItem.menu.connect('open-state-changed', (menu, open) => open && this._fit(menu));
        add(newItem.menu, _('New Folder'), () => makeFolder(this._desktopDir, _('New Folder')));
        newItem.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const dir = templatesDir();
        const templates = dir ? listTemplates(dir) : [];
        if (!templates.length) {
            const hint = new PopupMenu.PopupMenuItem(_('No templates'), {reactive: false});
            newItem.menu.addMenuItem(hint);
        }
        const addTemplates = (entries, prefix) => entries.forEach(entry => {
            if (entry.children) {
                if (entry.children.some(child => !child.children))
                    newItem.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(prefix + entry.name));
                addTemplates(entry.children, `${prefix}${entry.name} / `);
            } else {
                add(newItem.menu, entry.label,
                    () => copyTemplate(entry.file, this._desktopDir));
            }
        });
        addTemplates(templates, '');

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const pasteItem = this.menu.addAction(_('Paste'), () =>
            paste(this._desktopDir).catch(e => Main.notifyError(_('Desktop Icons Lite'), e.message)));
        pasteItem.sensitive = false;
        clipboardHasFiles().then(has => (pasteItem.sensitive = has)).catch(() => {});
        add(this.menu, _('Open in Files'), () =>
            Gio.AppInfo.launch_default_for_uri(this._desktopDir.get_uri(), global.create_app_launch_context(0, -1)));
        add(this.menu, _('Desktop Settings'), () => this._openSettings());
    }

    _fit(subMenu) {
        const [, menuHeight] = this.menu.actor.get_preferred_height(-1);
        const [, subHeight] = subMenu.actor.get_preferred_height(-1);
        const height = Math.min(menuHeight + subHeight, this._area.height);
        const gap = this.menu.actor.get_theme_node().get_length('-boxpointer-gap');
        const bottom = this._area.y + this._area.height;
        this._anchor.y = Math.min(this._click, bottom - height - gap - this._anchor.height - 1);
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
