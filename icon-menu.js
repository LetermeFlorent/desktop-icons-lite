import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {iconItem, iconRow, lazySubmenu, styleMenu} from './cascade.js';
import {cleanName, compress, copyPaths, nameError, rename, setClipboard, splitName, trash} from './fileops.js';
import {appsFor, fileManager, hasProgram, launchWith, openDefault, openTerminal, terminalFor} from './launch.js';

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

const report = async fn => {
    try {
        await fn();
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
            report(async () => {
                await rename(file, name);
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
    entry.clutter_text.set_selection(0, splitName(current)[0].length);
    return dialog;
}

function fillOpenWith(menu, files) {
    let apps = [];
    try {
        apps = appsFor(files);
    } catch (e) {
        console.warn(`desktop-icons-lite: ${e.message}`);
    }
    apps.forEach(app => {
        const item = new PopupMenu.PopupImageMenuItem(app.get_name(), app.get_icon());
        item.connect('activate', () => report(() => launchWith(app, files)));
        menu.addMenuItem(item);
    });
    if (!apps.length)
        menu.addMenuItem(new PopupMenu.PopupMenuItem(_('No applications'), {reactive: false}));
}

export function openIconMenu(icon, files) {
    const menu = new PopupMenu.PopupMenu(icon, 0.5, St.Side.TOP);
    track(menu, 'destroy', () => (menu.isOpen ? menu.close() : menu.destroy()));
    const manager = new PopupMenu.PopupMenuManager(icon);
    manager.addMenu(menu);
    Main.uiGroup.add_child(menu.actor);
    menu.actor.hide();
    styleMenu(menu);
    const addItem = (label, icon, action) => {
        const item = iconItem(label, icon, action);
        menu.addMenuItem(item);
        return item;
    };
    const add = (label, icon, action) => addItem(label, icon, () => report(action));
    const separator = () => menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
    const [first] = files;
    iconRow(menu, [
        {label: _('Cut'), icon: 'edit-cut-symbolic', action: () => report(() => setClipboard(true, files))},
        {label: _('Copy'), icon: 'edit-copy-symbolic', action: () => report(() => setClipboard(false, files))},
        ...(files.length === 1 ? [{label: _('Rename…'), icon: 'document-edit-symbolic', action: () => openRenameDialog(first)}] : []),
        {label: _('Move to Trash'), icon: 'user-trash-symbolic', action: () => trashFiles(files)},
        {label: _('Copy as Path'), icon: 'insert-link-symbolic', action: () => report(() => copyPaths(files))},
    ]);
    separator();
    add(_('Open'), 'document-open-symbolic', () => files.forEach(openDefault));
    lazySubmenu(menu, _('Open With'), 'document-open-symbolic', sub => fillOpenWith(sub, files));
    if (files.length === 1 && first.query_file_type(Gio.FileQueryInfoFlags.NONE, null) === Gio.FileType.DIRECTORY &&
        terminalFor(first))
        add(_('Open in Terminal'), 'utilities-terminal-symbolic', () => openTerminal(first));
    separator();
    if (hasProgram('zip'))
        add(_('Compress to ZIP File'), 'package-x-generic-symbolic', () => compress(files));
    separator();
    add(_('Show in Files'), 'system-file-manager-symbolic', () => fileManager('ShowItems', files));
    add(_('Properties'), 'document-properties-symbolic', () => fileManager('ShowItemProperties', files));
    icon.connectObject('destroy', () => menu.close(), menu);
    menu.connect('menu-closed', () => {
        manager.removeMenu(menu);
        menu.destroy();
    });
    menu.open();
    return menu;
}
