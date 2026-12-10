import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class DesktopIconsLitePrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage({title: _('Desktop'), icon_name: 'user-desktop-symbolic'});
        const icons = new Adw.PreferencesGroup({title: _('Icons')});
        const size = new Adw.SpinRow({
            title: _('Icon size'),
            adjustment: new Gtk.Adjustment({lower: 32, upper: 128, step_increment: 8}),
        });
        settings.bind('icon-size', size, 'value', Gio.SettingsBindFlags.DEFAULT);
        icons.add(size);
        const shown = new Adw.PreferencesGroup({title: _('Show on the desktop')});
        [['show-home', _('Home folder')], ['show-trash', _('Trash')], ['show-mounts', _('Mounted drives')]]
            .forEach(([key, title]) => {
                const row = new Adw.SwitchRow({title});
                settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
                shown.add(row);
            });
        page.add(icons);
        page.add(shown);
        window.add(page);
    }
}
