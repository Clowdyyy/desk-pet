// A plain resizable window used by the headless scenario to cover the pet.
imports.gi.versions.Gtk = '4.0';
const {Gtk, GLib} = imports.gi;
Gtk.init();
const w = new Gtk.Window({title: 'cover', default_width: 1800, default_height: 950});
w.present();
w.maximize();
new GLib.MainLoop(null, false).run();
