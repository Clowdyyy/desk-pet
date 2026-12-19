// Stands in for the Rust part when the pages are opened in an ordinary browser.
(() => {
    const listeners = {}, store = JSON.parse(localStorage.getItem('s') ?? '{}');
    const emit = (name, payload) => (listeners[name] ?? []).forEach(f => f({payload}));
    const M = window.MOCK = {calls: [], emit, place: [1500, 800], news: null, ai: null, cursor: [400, 300],
        screens: [{name: 'A', x: 0, y: 0, w: 1920, h: 1040, scale: 1, primary: true}]};
    const act = {
        settings_get: () => ({...store}), settings_patch: ({change}) => {
            Object.assign(store, change);
            localStorage.setItem('s', JSON.stringify(store));
            emit('settings', {...store});
        },
        monitors: () => M.screens, place: ({x, y}) => {
            M.place = [x, y];
        }, cursor: () => M.cursor, drag_end: () => M.place,
        status: () => ({cpu: 80, memory: 45, disk: 60, battery: {level: 72, charging: false}, idle: 0}),
        limits: () => ({detected: {claude: true, codex: true}, claude: {five_hour: {used: 30, resets_at: Date.now() / 1000 + 6000}}, codex: {five_hour: {used: 85, resets_at: Date.now() / 1000 + 3000}}}),
        key_has: () => !!M.key, key_set: ({key}) => {
            M.key = key;
        }, clipboard: () => M.clip ?? '', autostart: () => false, open_app: ({name}) => name === 'Telegram', volume: () => true, media: () => !!M.song, lock_screen: () => true,
        has_app: ({name}) => ['Telegram', 'Spotify'].includes(name), has_window: ({name}) => name === 'Chrome', window_action: ({target}) => target === 'Chrome' ? 1 : target === 'all' ? 3 : 0,
        now_playing: () => M.song ?? null, spotify: () => {
            M.song = {title: 'Queen — Bohemian Rhapsody', playing: true};
            return true;
        }, theme: () => true, settings_panel: () => true, desktop: () => true, screenshot: () => true, clipboard_set: () => true, empty_trash: () => true, power: () => true, online: () => true, open_notes: () => false,
        computer: () => ({memory: {free: 6.2e9, all: 16e9}, disk: {free: 120e9, all: 500e9}, cpu: 12, uptime: 7300}),
        update_check: () => M.news, update_install: async () => {
            for (let i = 0; i <= 10; i++) {
                await new Promise(r => setTimeout(r, M.step ?? 150));
                emit('progress', i / 10);
            }
            if (M.broken)
                throw 'broken';
            return new Promise(() => {});
        }, voice_ready: () => !!M.ear, voice_load: async () => {
            for (let i = 0; i <= 10; i++) {
                await new Promise(r => setTimeout(r, M.step ?? 150));
                emit('voice-load', i / 10);
            }
            if (M.broken)
                throw 'broken';
            M.ear = true;
        }, ai_send: a => M.ai?.(a) ?? Promise.reject('nokey'), debug_log: ({line}) => void (M.log ??= []).push(line),
    };
    window.__TAURI__ = {core: {invoke: async (name, args = {}) => {
        M.calls.push([name, args]);
        return act[name]?.(args);
    }}, event: {listen: async (name, f) => void (listeners[name] ??= []).push(f), emitTo: async (_, name, payload) => emit(name, payload)}, app: {getVersion: async () => M.version ?? '1.0.0'}};
})();
