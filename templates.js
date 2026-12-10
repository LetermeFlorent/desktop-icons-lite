import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.File.prototype, 'copy_async', 'copy_finish');

const ATTRIBUTES = 'standard::name,standard::display-name,standard::type,standard::is-hidden,standard::is-backup';

export function templatesDir() {
    const path = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_TEMPLATES);
    return path && path !== GLib.get_home_dir() ? Gio.File.new_for_path(path) : null;
}

export function listTemplates(dir) {
    const entries = [];
    try {
        const en = dir.enumerate_children(ATTRIBUTES, Gio.FileQueryInfoFlags.NONE, null);
        for (let info; (info = en.next_file(null));) {
            if (info.get_is_hidden() || info.get_is_backup() || info.get_file_type() === Gio.FileType.SYMBOLIC_LINK)
                continue;
            const file = dir.get_child(info.get_name());
            const name = info.get_display_name();
            if (info.get_file_type() === Gio.FileType.DIRECTORY)
                entries.push({name, file, children: listTemplates(file)});
            else
                entries.push({name, file});
        }
        en.close(null);
    } catch (e) {
        if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
            console.warn(`desktop-icons-lite: ${e.message}`);
    }
    const kept = entries.filter(entry => !entry.children || entry.children.length);
    const stems = kept.filter(entry => !entry.children).map(entry => stemOf(entry.name));
    kept.forEach(entry => {
        const stem = stemOf(entry.name);
        entry.label = entry.children || stems.indexOf(stem) !== stems.lastIndexOf(stem) ? entry.name : stem;
    });
    return kept.sort((a, b) => Boolean(b.children) - Boolean(a.children) || a.name.localeCompare(b.name));
}

function stemOf(name) {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(0, dot) : name;
}

export function uniqueTarget(destDir, name) {
    const dot = name.lastIndexOf('.');
    const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    let target = destDir.get_child(name);
    for (let n = 2; target.query_exists(null); n++)
        target = destDir.get_child(`${stem} (${n})${ext}`);
    return target;
}

export async function copyTemplate(file, destDir) {
    const target = uniqueTarget(destDir, file.get_basename());
    await file.copy_async(target, Gio.FileCopyFlags.NONE, GLib.PRIORITY_DEFAULT, null, null);
    return target;
}

export function makeFolder(destDir, name) {
    const target = uniqueTarget(destDir, name);
    target.make_directory(null);
    return target;
}
