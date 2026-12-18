// The app: its own window, name and icon for the settings. Started by its .desktop file: gjs -m app.js
import Adw from 'gi://Adw?version=1';
import Gtk from 'gi://Gtk?version=4.0';
import System from 'system';
import {SettingsPages} from './settingswindow.js';

export const APP_ID = 'io.github.clowdyyy.DeskPet';

const app = new Adw.Application({application_id: APP_ID});
app.connect('activate', () => {
    let win = app.get_active_window();
    if (!win) {
        Gtk.Window.set_default_icon_name(APP_ID);
        win = new Adw.PreferencesWindow({application: app});
        new SettingsPages().fill(win);
    }
    win.present();
});
System.exit(await app.runAsync([System.programInvocationName, ...ARGV]));
