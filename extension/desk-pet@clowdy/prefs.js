// The same settings, opened from GNOME's Extensions app.
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {SettingsPages} from './settingswindow.js';

export default class DeskPetPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        new SettingsPages().fill(window);
    }
}
