import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

export const MENU_CLASS = 'desktop-icons-lite-menu';

export function styleMenu(menu) {
    menu.actor.add_style_class_name(MENU_CLASS);
}

export function iconItem(label, iconName, action) {
    const item = new PopupMenu.PopupImageMenuItem(label, iconName);
    item.connect('activate', action);
    return item;
}

export function iconRow(menu, buttons) {
    const item = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
    item.add_style_class_name('desktop-icons-lite-row');
    const box = new St.BoxLayout({x_expand: true});
    item.add_child(box);
    const made = buttons.map(({label, icon, action}) => {
        const button = new St.Button({
            style_class: 'desktop-icons-lite-row-button',
            accessible_name: label,
            can_focus: true,
            x_expand: true,
            child: new St.Icon({icon_name: icon, style_class: 'popup-menu-icon'}),
        });
        button.connect('clicked', () => {
            menu.close();
            action();
        });
        box.add_child(button);
        return button;
    });
    menu.addMenuItem(item);
    return made;
}

export const CascadeMenuItem = GObject.registerClass(class CascadeMenuItem extends PopupMenu.PopupBaseMenuItem {
    _init(label, iconName, fill) {
        super._init();
        if (iconName)
            this.add_child(new St.Icon({icon_name: iconName, style_class: 'popup-menu-icon', x_align: Clutter.ActorAlign.END}));
        this.label = new St.Label({text: label, y_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this.add_child(this.label);
        this.label_actor = this.label;
        this.add_child(new St.Bin({x_expand: true}));
        this.add_child(new St.Icon({icon_name: 'pan-end-symbolic', style_class: 'popup-menu-icon', y_align: Clutter.ActorAlign.CENTER}));
        this.set_child_above_sibling(this._ornamentIcon, this.label);

        this.menu = new PopupMenu.PopupMenu(this, 0, St.Side.LEFT);
        styleMenu(this.menu);
        this.menu.actor.add_style_class_name('desktop-icons-lite-cascade');
        Main.uiGroup.add_child(this.menu.actor);
        this.menu.actor.hide();
        const item = this;
        const open = this.menu.open;
        this.menu.open = function (params) {
            if (this.isEmpty())
                fill(this);
            const area = Main.layoutManager.getWorkAreaForMonitor(Main.layoutManager.findIndexForActor(item));
            const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
            this.actor.style = `max-height: ${Math.round(area.height / scale)}px;`;
            return open.call(this, params);
        };
        new PopupMenu.PopupMenuManager(this).addMenu(this.menu);
        this.menu.connect('open-state-changed', (menu, isOpen) => {
            if (isOpen)
                this.add_style_pseudo_class('open');
            else
                this.remove_style_pseudo_class('open');
        });
        this.menu.actor.connect('key-press-event', (actor, event) => {
            const closing = this.menu.actor.arrowSide === St.Side.LEFT ? Clutter.KEY_Left : Clutter.KEY_Right;
            if (!this.menu.isOpen || event.get_key_symbol() !== closing)
                return Clutter.EVENT_PROPAGATE;
            this.menu.close();
            this.grab_key_focus();
            return Clutter.EVENT_STOP;
        });
        this.connect('destroy', () => this.menu.destroy());
    }

    _updateOrnamentStyle() {
    }

    _setParent(parent) {
        super._setParent(parent);
        this.menu._setParent(parent);
        parent?.connectObject('open-state-changed', (menu, isOpen) => {
            if (!isOpen)
                this.menu.close({animate: false});
        }, this);
    }

    activate(event) {
        if (event?.type() === Clutter.EventType.KEY_PRESS)
            return;
        this.menu.toggle();
    }
});

export function lazySubmenu(parent, label, iconName, fill) {
    const item = new CascadeMenuItem(label, iconName, fill);
    parent.addMenuItem(item);
    return item;
}
