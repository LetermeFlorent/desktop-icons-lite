import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {cleanName, nameError, rename, setClipboard, trash} from './fileops.js';

const ERRORS = {
    empty: () => _('The name cannot be empty.'),
    slash: () => _('The name cannot contain “/”.'),
    dots: () => _('“.” and “..” are reserved names.'),
    exists: () => _('A file with this name already exists.'),
    newline: () => _('The name cannot contain a line break.'),
    long: () => _('The name is too long.'),
};

const opened = new Set();

const track = (item, signal, close) => {
    opened.add(close);
    item.connect(signal, () => opened.delete(close));
    return item;
};

export function closeAll() {
    [...opened].forEach(close => close());
}

const report = fn => {
    try {
        fn();
    } catch (e) {
        Main.notifyError(_('File operation failed'), e.message);
    }
};

const hiddenWarning = name => name.startsWith('.') ? _('Names starting with “.” hide the file.') : '';

export function trashFiles(files) {
    report(() => trash(files));
}

export function openRenameDialog(file) {
    const dialog = new ModalDialog.ModalDialog({destroyOnClose: true});
    track(dialog, 'closed', () => dialog.close());
    const dir = file.get_parent();
    const current = file.get_basename();
    const entry = new St.Entry({text: current, can_focus: true, style_class: 'desktop-icon-rename'});
    const error = new St.Label({text: ''});
    dialog.contentLayout.add_child(new St.Label({text: _('Rename')}));
    dialog.contentLayout.add_child(entry);
    dialog.contentLayout.add_child(error);
    const update = () => {
        const code = nameError(dir, entry.text, current);
        error.text = code ? ERRORS[code]() : hiddenWarning(entry.text);
        return !code;
    };
    const accept = () => {
        const name = cleanName(entry.text);
        if (name === current)
            dialog.close();
        else if (update())
            report(() => {
                rename(file, name);
                dialog.close();
            });
    };
    entry.clutter_text.connect('text-changed', update);
    entry.clutter_text.connect('activate', accept);
    dialog.setButtons([
        {label: _('Cancel'), action: () => dialog.close(), key: Clutter.KEY_Escape},
        {label: _('Rename'), action: accept, default: true},
    ]);
    dialog.open();
    entry.grab_key_focus();
    const dot = current.lastIndexOf('.');
    entry.clutter_text.set_selection(0, dot > 0 ? dot : current.length);
    return dialog;
}

export function openIconMenu(icon, files) {
    const menu = new PopupMenu.PopupMenu(icon, 0.5, St.Side.TOP);
    track(menu, 'destroy', () => (menu.isOpen ? menu.close() : menu.destroy()));
    const manager = new PopupMenu.PopupMenuManager(icon);
    manager.addMenu(menu);
    Main.uiGroup.add_child(menu.actor);
    menu.actor.hide();
    if (files.length === 1)
        menu.addAction(_('Open'), () => icon.open());
    menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
    if (files.length === 1)
        menu.addAction(_('Rename…'), () => openRenameDialog(files[0]));
    menu.addAction(_('Copy'), () => setClipboard(false, files));
    menu.addAction(_('Cut'), () => setClipboard(true, files));
    menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
    menu.addAction(_('Move to Trash'), () => trashFiles(files));
    icon.connectObject('destroy', () => menu.close(), menu);
    menu.connect('menu-closed', () => {
        manager.removeMenu(menu);
        menu.destroy();
    });
    menu.open();
    return menu;
}
