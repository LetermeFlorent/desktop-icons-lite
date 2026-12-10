import GLib from 'gi://GLib';

export function loadPositions(settings) {
    return settings.get_value('positions').deepUnpack();
}

export function savePositions(settings, positions) {
    settings.set_value('positions', new GLib.Variant('a{s(ii)}', positions));
}
