// One conversation turn with desk_pet_agent.py: JSON lines both ways.
// The agent may call back into the shell (windows, actions, screenshots) and ask
// the user to confirm a command before it answers.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const IDLE_TIMEOUT_S = 130; // no message for this long -> give up; longer than the slowest local model may take (desk_pet_services.py)

// on: {status(text), heard(text, reply({handled, say})), call(name, args, reply(text, failed)), confirm(command, why, reply), done(out)}
export class AgentSession {
    constructor(dir, req, on) {
        this._on = on;
        this._ended = false;
        this._waiting = false; // a confirmation is open: the timeout waits too
        try {
            this._proc = Gio.Subprocess.new(['python3', '-I', `${dir}/desk_pet_agent.py`],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (e) {
            console.warn(`desk-pet: cannot start the agent: ${e.message}`);
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                this._end({ok: false, error: 'http'});
                return GLib.SOURCE_REMOVE;
            });
            return;
        }
        this._in = this._proc.get_stdin_pipe();
        this._out = new Gio.DataInputStream({base_stream: this._proc.get_stdout_pipe()});
        this._cancel = new Gio.Cancellable();
        this._write(req);
        this._arm();
        this._read();
    }

    _write(msg) {
        if (this._ended)
            return;
        try {
            this._in.write_all(new TextEncoder().encode(`${JSON.stringify(msg)}\n`), null);
        } catch (e) {
            console.warn(`desk-pet: agent write failed: ${e.message}`);
        }
    }

    _arm() {
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = this._waiting || this._ended ? 0 : GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, IDLE_TIMEOUT_S, () => {
            this._timer = 0;
            console.warn('desk-pet: the agent took too long');
            this._end({ok: false, error: 'net'});
            return GLib.SOURCE_REMOVE;
        });
    }

    _read() {
        this._out.read_line_async(GLib.PRIORITY_DEFAULT, this._cancel, (s, res) => {
            let line;
            try {
                [line] = s.read_line_finish_utf8(res);
            } catch (e) {
                if (!this._ended)
                    this._end({ok: false, error: 'net'});
                return;
            }
            if (line === null) { // the agent exited without a final answer
                if (!this._ended)
                    this._end({ok: false, error: 'net'});
                return;
            }
            this._arm();
            let msg = null;
            try {
                msg = JSON.parse(line);
            } catch (e) {
                console.warn(`desk-pet: agent said something odd: ${line.slice(0, 120)}`);
            }
            if (msg)
                this._handle(msg);
            if (!this._ended)
                this._read();
        });
    }

    _handle(msg) {
        switch (msg.type) {
        case 'status':
            this._on.status?.(String(msg.text ?? ''));
            break;
        case 'heard':
            this._on.heard?.(String(msg.text ?? ''), out => {
                if (msg.id && !this._ended) // {handled, say}: the shell may have done it already
                    this._write({id: msg.id, ...out});
            });
            break;
        case 'call':
            this._on.call(msg.name, msg.args ?? {}, (result, failed = false) => {
                if (!this._ended)
                    this._write({id: msg.id, result: String(result ?? 'ok'), failed: !!failed});
            });
            break;
        case 'confirm':
            this._waiting = true;
            this._arm();
            this._on.confirm(String(msg.command ?? ''), String(msg.why ?? ''), ok => {
                this._waiting = false;
                this._arm();
                if (!this._ended)
                    this._write({id: msg.id, ok: !!ok});
            });
            break;
        case 'done': {
            const {type: _t, ...out} = msg;
            this._end(out);
            break;
        }
        }
    }

    _end(out) {
        if (this._ended)
            return;
        this._ended = true;
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        this._cancel?.cancel();
        if (this._proc && !out.ok)
            this._proc.force_exit();
        this._on.done(out);
    }

    // the user stopped the autopilot: end now with this answer, without waiting for the agent's next step
    stopNow(out) {
        if (this._ended)
            return;
        this._proc?.force_exit();
        this._end(out);
    }

    // the pet is going away: stop quietly
    cancel() {
        if (this._ended)
            return;
        this._ended = true;
        if (this._timer)
            GLib.source_remove(this._timer);
        this._timer = 0;
        this._cancel?.cancel();
        this._proc?.force_exit();
    }
}
