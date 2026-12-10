import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.File.prototype, 'copy_async', 'copy_finish');
Gio._promisify(Gio.File.prototype, 'move_async', 'move_finish');
Gio._promisify(Gio.File.prototype, 'make_directory_async', 'make_directory_finish');
Gio._promisify(Gio.File.prototype, 'query_info_async', 'query_info_finish');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async', 'enumerate_children_finish');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async', 'next_files_finish');
Gio._promisify(Gio.FileEnumerator.prototype, 'close_async', 'close_finish');
Gio._promisify(Gio.File.prototype, 'set_display_name_async', 'set_display_name_finish');
Gio._promisify(Gio.File.prototype, 'trash_async', 'trash_finish');
Gio._promisify(Gio.Subprocess.prototype, 'wait_check_async', 'wait_check_finish');

const GNOME_FILES = 'x-special/gnome-copied-files';
const URI_LIST = 'text/uri-list';

export const cleanName = name => name.replace(/\s+$/, '');

export function nameError(dir, name, current = null) {
    name = cleanName(name);
    if (!name)
        return 'empty';
    if (name.includes('/'))
        return 'slash';
    if (/[\n\r]/.test(name))
        return 'newline';
    if (name === '.' || name === '..')
        return 'dots';
    if (new TextEncoder().encode(name).length > 255)
        return 'long';
    if (name !== current && dir.get_child(name).query_exists(null))
        return 'exists';
    return null;
}

export function splitName(name) {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
}

export function uniqueName(dir, name) {
    if (!dir.get_child(name).query_exists(null))
        return name;
    const [base, ext] = splitName(name);
    for (let n = 2; ; n++) {
        const candidate = `${base} (${n})${ext}`;
        if (!dir.get_child(candidate).query_exists(null))
            return candidate;
    }
}

export function rename(file, newName) {
    return file.set_display_name_async(newName, GLib.PRIORITY_DEFAULT, null);
}

export function trash(files) {
    return Promise.all(files.map(file => file.trash_async(GLib.PRIORITY_DEFAULT, null)));
}

export function zipCommand(files) {
    const dir = files[0].get_parent();
    const name = uniqueName(dir, `${splitName(files[0].get_basename())[0]}.zip`);
    return {dir, name, argv: ['zip', '-r', '-q', '-y', `./${name}`, ...files.map(file => `./${file.get_basename()}`)]};
}

export async function compress(files) {
    const {dir, name, argv} = zipCommand(files);
    const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE});
    launcher.set_cwd(dir.get_path());
    await launcher.spawnv(argv).wait_check_async(null);
    return dir.get_child(name);
}

export function encodeClipboard(cut, files) {
    return [cut ? 'cut' : 'copy', ...files.map(f => f.get_uri())].join('\n');
}

export function decodeClipboard(text) {
    const lines = text.split(/\r?\n/).filter(line => line && !line.startsWith('#'));
    const cut = lines[0] === 'cut';
    if (lines[0] === 'cut' || lines[0] === 'copy')
        lines.shift();
    const uris = lines.filter(line => line.includes('://'));
    return uris.length ? {cut, uris} : null;
}

export async function pasteInto(destDir, {cut, uris}) {
    const targets = [];
    for (const uri of uris) {
        const source = Gio.File.new_for_uri(uri);
        const parent = source.get_parent();
        if (cut && parent?.equal(destDir)) {
            targets.push(source);
            continue;
        }
        const target = destDir.get_child(uniqueName(destDir, source.get_basename()));
        if (cut)
            await source.move_async(target, Gio.FileCopyFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, null, null);
        else
            await copyTree(source, target);
        targets.push(target);
    }
    return targets;
}

export async function eachChild(dir, attributes, action) {
    const en = await dir.enumerate_children_async(attributes, Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, null);
    try {
        for (let infos; (infos = await en.next_files_async(64, GLib.PRIORITY_DEFAULT, null)).length;) {
            for (const info of infos)
                await action(dir.get_child(info.get_name()), info);
        }
    } finally {
        await en.close_async(GLib.PRIORITY_DEFAULT, null);
    }
}

async function copyTree(source, target) {
    const info = await source.query_info_async('standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, null);
    if (info.get_file_type() !== Gio.FileType.DIRECTORY) {
        await source.copy_async(target, Gio.FileCopyFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, null, null);
        return;
    }
    await target.make_directory_async(GLib.PRIORITY_DEFAULT, null);
    await eachChild(source, 'standard::name', child => copyTree(child, target.get_child(child.get_basename())));
}

async function clipboard() {
    const {default: St} = await import('gi://St');
    return [St.Clipboard.get_default(), St.ClipboardType.CLIPBOARD];
}

export async function setClipboard(cut, files) {
    const [cb, type] = await clipboard();
    cb.set_content(type, GNOME_FILES, new GLib.Bytes(new TextEncoder().encode(encodeClipboard(cut, files))));
}

export async function copyPaths(files) {
    const [cb, type] = await clipboard();
    cb.set_text(type, files.map(file => file.get_path() ?? file.get_uri()).join('\n'));
}

async function clipboardMime() {
    const [cb, type] = await clipboard();
    const mimes = cb.get_mimetypes(type);
    return [cb, type, [GNOME_FILES, URI_LIST].find(m => mimes.includes(m))];
}

export async function clipboardHasFiles() {
    return Boolean((await clipboardMime())[2]);
}

export async function paste(destDir) {
    const [cb, type, mime] = await clipboardMime();
    if (!mime)
        return [];
    const text = await new Promise(resolve => cb.get_content(type, mime, (_cb, b) => resolve(b && new TextDecoder().decode(b.get_data()))));
    const data = text && decodeClipboard(text);
    if (!data)
        return [];
    const files = await pasteInto(destDir, data);
    if (data.cut)
        cb.set_text(type, '');
    return files;
}
