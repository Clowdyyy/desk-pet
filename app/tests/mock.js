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
        }, clipboard: () => M.clip ?? '', autostart: () => false, open_app: ({name}) => name === 'Telegram', volume: () => true, media: () => true, lock_screen: () => true,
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
