import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

Gio._promisify(Gio.DBusConnection.prototype, 'call', 'call_finish');

const TERMINALS = [
    ['xdg-terminal-exec'],
    ['ptyxis', '--new-window', '-d'],
    ['gnome-terminal', '--working-directory'],
    ['kgx', '--working-directory'],
];

export const hasProgram = name => Boolean(GLib.find_program_in_path(name));

const launchContext = () => global.create_app_launch_context(0, -1);

export function spawn(argv, cwd = null) {
    const pid = Shell.util_spawn_async(cwd, argv, launchContext().get_environment(),
        GLib.SpawnFlags.SEARCH_PATH | GLib.SpawnFlags.DO_NOT_REAP_CHILD);
    GLib.child_watch_add(GLib.PRIORITY_DEFAULT, pid, () => {});
}

export function terminalFor(dir) {
    const command = TERMINALS.find(([name]) => hasProgram(name));
    return command && (command.length > 1 ? [...command, dir.get_path()] : command);
}

export const openTerminal = dir => spawn(terminalFor(dir), dir.get_path());

export const openSettingsPanel = panel => spawn(['gnome-control-center', panel]);

export const openDefault = file =>
    Gio.AppInfo.launch_default_for_uri_async(file.get_uri(), launchContext(), null, null);

export const fileManager = (method, files) => Gio.DBus.session.call(
    'org.freedesktop.FileManager1', '/org/freedesktop/FileManager1', 'org.freedesktop.FileManager1', method,
    new GLib.Variant('(ass)', [files.map(file => file.get_uri()), '']), null, Gio.DBusCallFlags.NONE, -1, null);

const contentType = file =>
    file.query_info('standard::content-type', Gio.FileQueryInfoFlags.NONE, null).get_content_type();

export function appsFor(files) {
    const lists = files.map(file => Gio.AppInfo.get_all_for_type(contentType(file)).filter(app => app.should_show()));
    return lists[0].filter(app => lists.every(list => list.some(other => other.get_id() === app.get_id())));
}

export const launchWith = (app, files) => app.launch(files, launchContext());
