#!/usr/bin/env python3
"""A small accessible window for the autopilot scenarios: a chat list, a message field, Send, Delete, a password.
Every click and every text that arrives is written as a JSON line to $PILOT_LOG."""
import json
import os
import sys

import gi
gi.require_version('Gtk', '4.0')
gi.require_version('Gdk', '4.0')
from gi.repository import Gdk, GLib, Gtk  # noqa: E402

LOG = os.environ.get('PILOT_LOG', '/dev/null')


def log(event, target, value=''):
    with open(LOG, 'a') as f:
        f.write(json.dumps({'event': event, 'target': target, 'value': value}, ensure_ascii=False) + '\n')


def build(app):
    win = Gtk.ApplicationWindow(application=app, title='Pilot test', default_width=700, default_height=500)
    box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, margin_top=12, margin_start=12, margin_end=12)
    chats = Gtk.ListBox()
    for name in ('Азиз', 'Bobur', 'Mum'):
        row = Gtk.ListBoxRow(child=Gtk.Label(label=name, xalign=0))
        row.update_property([Gtk.AccessibleProperty.LABEL], [name])
        chats.append(row)
    chats.connect('row-activated', lambda _l, row: log('click', row.get_child().get_label()))
    chats.connect('row-selected', lambda _l, row: row and log('click', row.get_child().get_label()))
    box.append(chats)
    entry = Gtk.Entry(placeholder_text='Message')
    entry.update_property([Gtk.AccessibleProperty.LABEL], ['Message'])
    entry.connect('changed', lambda e: log('text', 'Message', e.get_text()))
    box.append(entry)
    for label in ('Отправить', 'Удалить'):
        b = Gtk.Button(label=label)
        b.connect('clicked', lambda _b, label=label: log('click', label))
        box.append(b)
    pw = Gtk.PasswordEntry()
    pw.update_property([Gtk.AccessibleProperty.LABEL], ['Password'])
    box.append(pw)
    win.set_child(box)
    press = Gtk.GestureClick(button=0)
    press.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
    press.connect('pressed', lambda g, n, x, y: log('press', f'{round(x)},{round(y)}', str(n)))
    win.add_controller(press)
    keys = Gtk.EventControllerKey()
    keys.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
    keys.connect('key-pressed', lambda c, keyval, code, mods: log('key', Gdk.keyval_name(keyval)) and False)
    win.add_controller(keys)
    focus = Gtk.EventControllerFocus()
    focus.connect('enter', lambda c: log('focus', 'Message'))
    entry.add_controller(focus)
    win.present()


app = Gtk.Application(application_id='io.github.clowdyyy.PilotTest')
app.connect('activate', build)
sys.exit(app.run([]))
