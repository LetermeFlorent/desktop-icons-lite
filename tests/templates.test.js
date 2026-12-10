import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {copyTemplate, listTemplates, makeFolder, uniqueTarget} from '../templates.js';
import {exit} from 'system';

let failed = 0;
const eq = (got, want, name) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
        failed++;
        print(`FAIL ${name}: ${JSON.stringify(got)} != ${JSON.stringify(want)}`);
    }
};

const root = Gio.File.new_for_path(GLib.dir_make_tmp('dil-templates-XXXXXX'));
const tpl = root.get_child('tpl');
const desk = root.get_child('desk');
const write = (dir, name, text) => dir.get_child(name).replace_contents(text, null, false, 0, null);
[tpl, desk, tpl.get_child('Office'), tpl.get_child('Empty')].forEach(d => d.make_directory(null));
write(tpl, 'b.txt', 'b');
write(tpl, 'A note.md', 'a');
write(tpl, '.hidden', 'h');
write(tpl.get_child('Office'), 'sheet.ods', 's');
write(tpl, 'Same.txt', 't');
write(tpl, 'Same.odt', 'o');
tpl.get_child('broken').make_symbolic_link('/nonexistent-dil', null);
tpl.get_child('Empty').get_child('.hidden').replace_contents('h', null, false, 0, null);

const list = listTemplates(tpl);
eq(list.map(e => e.name), ['Office', 'A note.md', 'b.txt', 'Same.odt', 'Same.txt'], 'sorted, folders first, hidden, broken and empty skipped');
eq(list.map(e => e.label), ['Office', 'A note', 'b', 'Same.odt', 'Same.txt'], 'labels keep extension only on same stem');
eq(list[0].children.map(e => e.name), ['sheet.ods'], 'subfolder children');
eq(listTemplates(root.get_child('missing')), [], 'missing dir');

eq(uniqueTarget(desk, 'b.txt').get_basename(), 'b.txt', 'free name');
eq((await copyTemplate(list[2].file, desk)).get_basename(), 'b.txt', 'copy');
eq((await copyTemplate(list[2].file, desk)).get_basename(), 'b (2).txt', 'copy again');
eq(new TextDecoder().decode(desk.get_child('b (2).txt').load_contents(null)[1]), 'b', 'content copied');
eq(makeFolder(desk, 'New Folder').get_basename(), 'New Folder', 'folder');
eq(makeFolder(desk, 'New Folder').get_basename(), 'New Folder (2)', 'folder again');

const rm = file => {
    const en = file.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
    for (let info; (info = en.next_file(null));) {
        const child = file.get_child(info.get_name());
        if (info.get_file_type() === Gio.FileType.DIRECTORY)
            rm(child);
        else
            child.delete(null);
    }
    file.delete(null);
};
rm(root);

print(failed ? `${failed} failed` : 'all passed');
exit(failed ? 1 : 0);
