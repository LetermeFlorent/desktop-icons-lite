import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {cleanName, compress, decodeClipboard, encodeClipboard, nameError, pasteInto, rename, trash, uniqueName, zipCommand} from '../fileops.js';
import {exit} from 'system';

let failed = 0;
const eq = (got, want, name) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
        failed++;
        print(`FAIL ${name}: ${JSON.stringify(got)} != ${JSON.stringify(want)}`);
    }
};

const root = Gio.File.new_for_path(`${GLib.get_home_dir()}/.ia/hs/fileops-${GLib.uuid_string_random()}`);
const src = root.get_child('src');
const dest = root.get_child('dest');
root.make_directory_with_parents(null);
src.make_directory(null);
dest.make_directory(null);
const write = (dir, name) => {
    dir.get_child(name).replace_contents(new TextEncoder().encode(name), null, false, Gio.FileCreateFlags.NONE, null);
    return dir.get_child(name);
};
const names = dir => {
    const out = [];
    const en = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
    for (let info; (info = en.next_file(null));)
        out.push(info.get_name());
    return out.sort();
};

const a = write(src, 'a.txt');
write(src, 'b');
eq(nameError(src, ''), 'empty', 'empty name');
eq(nameError(src, 'x/y'), 'slash', 'slash');
eq(nameError(src, '..'), 'dots', 'dots');
eq(nameError(src, 'b'), 'exists', 'exists');
eq(nameError(src, 'a.txt', 'a.txt'), null, 'same name ok');
eq(nameError(src, 'c'), null, 'free name');
eq(nameError(src, 'a\nb'), 'newline', 'newline');
eq(nameError(src, 'é'.repeat(128)), 'long', 'too long bytes');
eq(nameError(src, 'x'.repeat(255)), null, '255 bytes ok');
eq(nameError(src, 'b  '), 'exists', 'trailing spaces trimmed');
eq(nameError(src, '   '), 'empty', 'only spaces');
eq(cleanName('c.txt  '), 'c.txt', 'clean trailing');
eq(cleanName(' c'), ' c', 'keep leading');

eq(uniqueName(src, 'c.txt'), 'c.txt', 'unique free');
eq(uniqueName(src, 'a.txt'), 'a (2).txt', 'unique ext');
eq(uniqueName(src, 'b'), 'b (2)', 'unique no ext');

const text = encodeClipboard(true, [a]);
eq(text, `cut\n${a.get_uri()}`, 'encode');
eq(decodeClipboard(text), {cut: true, uris: [a.get_uri()]}, 'decode gnome');
eq(decodeClipboard(`# c\r\n${a.get_uri()}\r\n`), {cut: false, uris: [a.get_uri()]}, 'decode uri-list');
eq(decodeClipboard('hello'), null, 'decode text');

const sub = src.get_child('dir');
sub.make_directory(null);
write(sub, 'inner');
await pasteInto(dest, {cut: false, uris: [a.get_uri(), sub.get_uri()]});
await pasteInto(dest, {cut: false, uris: [a.get_uri()]});
eq(names(dest), ['a (2).txt', 'a.txt', 'dir'], 'copy unique');
eq(names(dest.get_child('dir')), ['inner'], 'copy tree');
eq(names(src), ['a.txt', 'b', 'dir'], 'copy keeps source');
await pasteInto(dest, {cut: true, uris: [src.get_child('b').get_uri()]});
eq(names(src), ['a.txt', 'dir'], 'cut removes source');
eq(names(dest).includes('b'), true, 'cut moves');

eq((await rename(a, 'r.txt')).get_basename(), 'r.txt', 'rename');
const t = write(src, 'trash-me');
await trash([t]);
eq(t.query_exists(null), false, 'trash');
const bin = Gio.File.new_for_uri('trash:///');
const ten = bin.enumerate_children('standard::name,trash::orig-path', Gio.FileQueryInfoFlags.NONE, null);
for (let info; (info = ten.next_file(null));) {
    if (info.get_attribute_byte_string('trash::orig-path') === t.get_path())
        bin.get_child(info.get_name()).delete(null);
}

const dash = write(dest, '-dash.txt');
eq(zipCommand([dest.get_child('a.txt'), dash]).argv, ['zip', '-r', '-q', '-y', './a.zip', './a.txt', './-dash.txt'], 'zip command');
const zipped = await compress([dest.get_child('a.txt'), dest.get_child('dir'), dash]);
eq(zipped.get_basename(), 'a.zip', 'zip name');
const [, listing] = GLib.spawn_command_line_sync(`unzip -Z1 ${GLib.shell_quote(zipped.get_path())}`);
eq(new TextDecoder().decode(listing).trim().split('\n').sort(), ['-dash.txt', 'a.txt', 'dir/', 'dir/inner'], 'zip content');
eq((await compress([dest.get_child('a.txt')])).get_basename(), 'a (2).zip', 'zip unique name');
let zipError = null;
await compress([dest.get_child('missing')]).catch(e => (zipError = e.message));
eq(Boolean(zipError), true, 'zip failure rejects');

GLib.spawn_command_line_sync(`rm -rf ${GLib.shell_quote(root.get_path())}`);
print(failed ? `${failed} failed` : 'all passed');
exit(failed ? 1 : 0);
