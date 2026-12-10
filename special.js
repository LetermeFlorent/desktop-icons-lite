import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {iconItem, styleMenu} from './cascade.js';
import {eachChild} from './fileops.js';
import {DesktopIcon} from './icon.js';

export const TRASH = Gio.File.new_for_uri('trash:///');
const ITEM_COUNT = 'trash::item-count';

const info = (name, gicon) => {
    const result = new Gio.FileInfo();
    result.set_display_name(name);
    result.set_icon(gicon);
    return result;
};

const trashIsEmpty = () => {
    try {
        return TRASH.query_info(ITEM_COUNT, Gio.FileQueryInfoFlags.NONE, null)
            .get_attribute_uint32(ITEM_COUNT) === 0;
    } catch {
        return true;
    }
};

Gio._promisify(Gio.File.prototype, 'delete_async', 'delete_finish');

const emptyTrash = () => eachChild(TRASH, 'standard::name', child => child.delete_async(GLib.PRIORITY_DEFAULT, null));

function confirmEmptyTrash() {
    const dialog = new ModalDialog.ModalDialog({destroyOnClose: true});
    [[_('Empty all items from Trash?'), 'headline'], [_('All items in the Trash will be permanently deleted.'), null]]
        .forEach(([text, style_class]) => {
            const label = new St.Label({text, style_class});
            label.clutter_text.set({line_wrap: true, ellipsize: 0});
            dialog.contentLayout.add_child(label);
        });
    dialog.setButtons([
        {label: _('Cancel'), action: () => dialog.close(), key: Clutter.KEY_Escape},
        {label: _('Empty Trash'), action: () => {
            dialog.close();
            emptyTrash().catch(e => Main.notifyError(_('File operation failed'), e.message));
        }},
    ]);
    dialog.open();
}

export function specialItems(settings, volumes) {
    const items = [];
    if (settings.get_boolean('show-home'))
        items.push({key: '/home', file: Gio.File.new_for_path(GLib.get_home_dir()), info: info(_('Home'), Gio.ThemedIcon.new('user-home'))});
    if (settings.get_boolean('show-trash')) {
        const icon = trashIsEmpty() ? 'user-trash' : 'user-trash-full';
        items.push({key: '/trash', file: TRASH, info: info(_('Trash'), Gio.ThemedIcon.new(icon)), trash: true});
    }
    if (settings.get_boolean('show-mounts')) {
        volumes.get_mounts().filter(mount => !mount.is_shadowed()).forEach(mount => items.push({
            key: `/mount/${mount.get_root().get_uri()}`,
            file: mount.get_root(),
            info: info(mount.get_name(), mount.get_icon()),
            mount,
        }));
    }
    return items;
}

export const SpecialIcon = GObject.registerClass(
class SpecialIcon extends DesktopIcon {
    _init(item, iconSize, cell) {
        super._init(item.file, item.info, iconSize, cell);
        this._item = item;
    }

    shows(info, item) {
        return super.shows(info) && item.mount === this._item.mount;
    }

    selection() {
        return [this.file];
    }

    vfunc_button_press_event(event) {
        if (event.get_button() !== 3)
            return super.vfunc_button_press_event(event);
        this.emit('selected');
        this._openMenu();
        return Clutter.EVENT_STOP;
    }

    vfunc_key_press_event(event) {
        const key = event.get_key_symbol();
        if (key === Clutter.KEY_Return || key === Clutter.KEY_KP_Enter) {
            this.open();
            return Clutter.EVENT_STOP;
        }
        return St.Button.prototype.vfunc_key_press_event.call(this, event);
    }

    _openMenu() {
        const menu = new PopupMenu.PopupMenu(this, 0.5, St.Side.TOP);
        const manager = new PopupMenu.PopupMenuManager(this);
        manager.addMenu(menu);
        Main.uiGroup.add_child(menu.actor);
        menu.actor.hide();
        styleMenu(menu);
        menu.addMenuItem(iconItem(_('Open'), 'document-open-symbolic', () => this.open()));
        const {mount} = this._item;
        if (this._item.trash) {
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            const empty = iconItem(_('Empty Trash'), 'user-trash-symbolic', () => confirmEmptyTrash());
            empty.setSensitive(!trashIsEmpty());
            menu.addMenuItem(empty);
        }
        if (mount?.can_eject() || mount?.can_unmount()) {
            menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            menu.addMenuItem(iconItem(mount.can_eject() ? _('Eject') : _('Unmount'), 'media-eject-symbolic', () => {
                const op = new Gio.MountOperation();
                if (mount.can_eject())
                    mount.eject_with_operation(Gio.MountUnmountFlags.NONE, op, null, null);
                else
                    mount.unmount_with_operation(Gio.MountUnmountFlags.NONE, op, null, null);
            }));
        }
        this.connectObject('destroy', () => menu.close(), menu);
        menu.connect('menu-closed', () => {
            manager.removeMenu(menu);
            menu.destroy();
        });
        menu.open();
    }
});
