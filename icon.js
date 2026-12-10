import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import {openIconMenu, openRenameDialog, trashFiles} from './icon-menu.js';

let mouseSettings = null;
const doubleClickTime = () =>
    (mouseSettings ??= new Gio.Settings({schema_id: 'org.gnome.desktop.peripherals.mouse'})).get_int('double-click');

const isFileIcon = a => a instanceof DesktopIcon && !a.key?.startsWith('/');

export const DesktopIcon = GObject.registerClass({
    Signals: {'selected': {}},
}, class DesktopIcon extends St.Button {
    _init(file, info, iconSize, cell) {
        super._init({
            style_class: 'desktop-icon',
            width: cell.width,
            height: cell.height,
            can_focus: true,
            button_mask: St.ButtonMask.PRIMARY | St.ButtonMask.SECONDARY,
        });
        this.file = file;
        this._name = info.get_display_name();
        this._gicon = info.get_icon();
        this._selected = false;
        const box = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        box.add_child(new St.Icon({gicon: info.get_icon(), icon_size: iconSize, x_align: Clutter.ActorAlign.CENTER}));
        const label = new St.Label({text: info.get_display_name(), style_class: 'desktop-icon-label'});
        label.clutter_text.set({line_wrap: true, ellipsize: 3});
        box.add_child(label);
        this.set_child(box);
        this._delegate = this;
        DND.makeDraggable(this);
    }

    shows(info) {
        const gicon = info.get_icon();
        return info.get_display_name() === this._name && (gicon === this._gicon || (this._gicon?.equal(gicon) ?? false));
    }

    getDragActor() {
        return new Clutter.Clone({source: this, width: this.width, height: this.height, opacity: 200});
    }

    getDragActorSource() {
        return this;
    }

    draggedIcons() {
        return this.selected ? this.get_parent().get_children().filter(a => a === this || (isFileIcon(a) && a.selected)) : [this];
    }

    get selected() {
        return this._selected;
    }

    set selected(value) {
        if (value === this._selected)
            return;
        this._selected = value;
        if (value)
            this.add_style_pseudo_class('selected');
        else
            this.remove_style_pseudo_class('selected');
    }

    selection() {
        const others = this.get_parent()?.get_children().filter(a => a !== this && isFileIcon(a) && a.selected) ?? [];
        return [this.file, ...(this.selected ? others.map(icon => icon.file) : [])];
    }

    vfunc_button_press_event(event) {
        this.grab_key_focus();
        const button = event.get_button();
        if (button === 1 && event.get_state() & Clutter.ModifierType.CONTROL_MASK) {
            this.selected = !this.selected;
            return Clutter.EVENT_STOP;
        }
        if (!this.selected)
            this.emit('selected');
        const time = event.get_time();
        const double = button === 1 && time - (this._lastClick ?? -1e9) < doubleClickTime();
        this._lastClick = button === 1 && !double ? time : null;
        if (double)
            this.open();
        else if (button === 3)
            openIconMenu(this, this.selection());
        return button === 1 ? Clutter.EVENT_PROPAGATE : Clutter.EVENT_STOP;
    }

    vfunc_key_press_event(event) {
        const key = event.get_key_symbol();
        if (key === Clutter.KEY_Delete) {
            trashFiles(this.selection());
            return Clutter.EVENT_STOP;
        }
        if (key === Clutter.KEY_F2) {
            openRenameDialog(this.file);
            return Clutter.EVENT_STOP;
        }
        if (key === Clutter.KEY_Return || key === Clutter.KEY_KP_Enter) {
            this.open();
            return Clutter.EVENT_STOP;
        }
        return super.vfunc_key_press_event(event);
    }

    open() {
        Gio.AppInfo.launch_default_for_uri_async(this.file.get_uri(), global.create_app_launch_context(0, -1), null, null);
    }
});
