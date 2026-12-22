//! What he makes of the sound: was he called, what was said after it, when did it end.
//! The same rules as in desk_pet_wake.py of the GNOME version; tests/test_wake.py and the tests below
//! share their examples. No microphone, no clock and no speech model in here.
use std::collections::{HashSet, VecDeque};

pub const RATE: usize = 16000;
pub const CHUNK: usize = RATE / 10; // a tenth of a second
const STEP_S: f64 = 0.1;
const END_SILENCE_S: f64 = 0.8; // this much quiet after speech ends the request
const NO_SPEECH_S: f64 = 5.0; // called but nothing said
const MAX_S: f64 = 12.0;

const CALLS: [&str; 19] = ["эй", "хей", "привет", "слушай", "окей", "ок", "hey", "hi", "hello", "okay", "ok", "listen", "hoy", "salom", "eshit", "qara", "assalomu", "хой", "салом"];
/// how a quick "эй" / "hey" can come out: the name must be clearer then
const SOFT: [&str; 13] = ["и", "э", "ей", "хэй", "кей", "ты", "ай", "a", "he", "they", "oy", "xoy", "ой"];
const VOWELS: &str = "аояеиэыйуюёaeiouy";
const NEAR: [&str; 19] = ["аоя", "еиэый", "ую", "сз", "тд", "пб", "кг", "фв", "шжщ", "мн", "ae", "iey", "ou", "sz", "td", "pb", "kgc", "fv", "mn"];
const RU_EN: [(char, &str); 33] = [
    ('а', "a"), ('б', "b"), ('в', "v"), ('г', "g"), ('д', "d"), ('е', "e"), ('ё', "e"), ('ж', "zh"), ('з', "z"), ('и', "i"), ('й', "y"),
    ('к', "k"), ('л', "l"), ('м', "m"), ('н', "n"), ('о', "o"), ('п', "p"), ('р', "r"), ('с', "s"), ('т', "t"), ('у', "u"), ('ф', "f"),
    ('х', "h"), ('ц', "ts"), ('ч', "ch"), ('ш', "sh"), ('щ', "sh"), ('ъ', ""), ('ы', "i"), ('ь', ""), ('э', "e"), ('ю', "yu"), ('я', "ya"),
];
const EN_RU: [(&str, &str); 36] = [
    ("sh", "ш"), ("ch", "ч"), ("zh", "ж"), ("th", "т"), ("ph", "ф"), ("ck", "к"), ("oo", "у"), ("ee", "и"), ("ya", "я"), ("yu", "ю"),
    ("a", "а"), ("b", "б"), ("c", "к"), ("d", "д"), ("e", "е"), ("f", "ф"), ("g", "г"), ("h", "х"), ("i", "и"), ("j", "ж"), ("k", "к"),
    ("l", "л"), ("m", "м"), ("n", "н"), ("o", "о"), ("p", "п"), ("q", "к"), ("r", "р"), ("s", "с"), ("t", "т"), ("u", "у"), ("v", "в"),
    ("w", "в"), ("x", "кс"), ("y", "и"), ("z", "з"),
];

fn is_call(w: &str) -> bool {
    CALLS.contains(&w)
}
fn is_soft(w: &str) -> bool {
    SOFT.contains(&w)
}

pub fn norm(word: &str) -> String {
    word.to_lowercase().replace('ё', "е").chars().filter(|c| matches!(c, 'a'..='z' | 'а'..='я') && !matches!(c, 'ь' | 'ъ')).collect()
}

/// The name in the letters of the recogniser's language: "Casper" for a Russian model -> "каспер".
pub fn in_script(name: &str, lang: &str) -> String {
    let n = norm(name);
    if lang == "ru" && n.contains(|c: char| c.is_ascii_lowercase()) {
        let (mut left, mut out) = (n.as_str(), String::new());
        while let Some(c) = left.chars().next() {
            if let Some((from, to)) = EN_RU.iter().find(|(from, _)| left.starts_with(from)) {
                out += to;
                left = &left[from.len()..];
            } else {
                out.push(c);
                left = &left[c.len_utf8()..];
            }
        }
        return out;
    }
    if lang == "en" {
        return n.chars().map(|c| RU_EN.iter().find(|(r, _)| *r == c).map_or(c.to_string(), |(_, e)| (*e).into())).collect();
    }
    n
}

fn swap(a: char, b: char) -> f64 {
    let vowel = |c| VOWELS.contains(c);
    if a == b {
        0.0
    } else if NEAR.iter().any(|g| g.contains(a) && g.contains(b)) {
        if vowel(a) { 0.3 } else { 0.4 }
    } else if vowel(a) && vowel(b) {
        0.7
    } else {
        1.0
    }
}

fn extra(c: char) -> f64 {
    if "тдtd".contains(c) {
        0.5
    } else if VOWELS.contains(c) {
        0.6
    } else {
        1.0
    }
}

/// How differently two words sound: an edit distance where close sounds are cheap
/// (an unknown "асми" comes out as "асме", "астме", "а сми").
pub fn distance(a: &str, b: &str) -> f64 {
    let b: Vec<char> = b.chars().collect();
    let mut prev = vec![0.0];
    for &c in &b {
        prev.push(prev[prev.len() - 1] + extra(c));
    }
    for ca in a.chars() {
        let mut cur = vec![prev[0] + extra(ca)];
        for (j, &cb) in b.iter().enumerate() {
            cur.push((prev[j + 1] + extra(ca)).min(cur[j] + extra(cb)).min(prev[j] + swap(ca, cb)));
        }
        prev = cur;
    }
    prev[prev.len() - 1]
}

fn len(s: &str) -> usize {
    s.chars().count()
}

/// words of one phrase -> index after the wake phrase. Whole words only: "эй, будь добр" is not "эй, бу".
/// A name the model does not know comes out in pieces ("асми" -> "а сми"), so up to 3 words are joined.
/// variants: how this user's voice comes out (learned in training). strict: for guesses that are not final yet.
pub fn find_wake(words: &[String], name: &str, variants: &[String], strict: bool, lang: &str) -> Option<usize> {
    let mut name = in_script(name, lang);
    if name.is_empty() {
        name = if lang == "en" { "boo".into() } else { "бу".into() };
    }
    let n = len(&name);
    let known: HashSet<String> = variants.iter().map(|v| norm(v)).filter(|v| len(v) >= 3).collect();
    let longest = known.iter().map(|v| len(v)).max().unwrap_or(0).max(n) + 2;
    // start = 0 with no call word: the name opens the phrase ("Асми!", "Асми, открой ютуб"); else after a call word
    for start in 0..=words.len() {
        let call = if start > 0 { norm(&words[start - 1]) } else { String::new() };
        let called = is_call(&call);
        if start > 0 && !called && !is_soft(&call) {
            continue;
        }
        let limit = if n < 4 {
            0.0
        } else if called && !strict {
            0.95 + 0.2 * (n.max(5) - 5) as f64
        } else if call.is_empty() || strict {
            0.35
        } else {
            0.55
        };
        let (mut joined, mut best) = (String::new(), None::<(f64, usize)>);
        for (j, word) in words.iter().enumerate().skip(start).take(3) {
            joined += &norm(word);
            if called && j == start && n >= 4 && known.iter().chain([&name]).any(|x| joined.starts_with(x.as_str()) && len(&joined) > len(x) + 2) {
                return Some(j); // the name ran into the next word: "асмесделай громче"
            }
            if len(&joined) > longest {
                break;
            }
            let cost = if known.contains(&joined) { 0.0 } else { distance(&joined, &name) };
            if cost <= limit && best.is_none_or(|b| cost < b.0) {
                best = Some((cost, j + 1));
            }
        }
        if let Some((_, after)) = best {
            return Some(after);
        }
    }
    None
}

/// A training phrase -> how the name came out, or None when it sounds like something else.
pub fn learn(words: &[String], name: &str, lang: &str) -> Option<String> {
    let mut ws: Vec<String> = words.iter().map(|w| norm(w)).collect();
    while ws.len() > 1 && (is_call(&ws[0]) || is_soft(&ws[0])) {
        ws.remove(0);
    }
    let (joined, target) = (ws.concat(), in_script(name, lang));
    if len(&joined) < 2 || len(&joined) > len(&target) + 3 || ws.len() > 3 {
        return None;
    }
    (distance(&joined, &target) <= (0.5 * len(&target) as f64).max(1.5)).then_some(joined)
}

/// A word in the model's own pieces, longest first: "привет" -> "▁при ве т"; None if it has no such letters.
fn split_word(word: &str, pieces: &HashSet<String>) -> Option<String> {
    let all: Vec<char> = format!("\u{2581}{word}").chars().collect();
    let (mut left, mut out) = (&all[..], Vec::new());
    while !left.is_empty() {
        let n = (1..=left.len()).rev().find(|&n| pieces.contains(&left[..n].iter().collect::<String>()))?;
        out.push(left[..n].iter().collect::<String>());
        left = &left[n..];
    }
    Some(out.join(" "))
}

/// Lines for the recogniser's hints: the name alone and after the usual call words.
pub fn name_hints(name: &str, lang: &str, pieces: &HashSet<String>) -> Vec<String> {
    if len(name) < 3 {
        return vec![];
    }
    // the English model writes names and the first word with a capital; lower-case hints do nothing there
    let pieces_of = |word: &str| {
        let mut left = word.chars();
        let capital: String = left.next().into_iter().flat_map(char::to_uppercase).chain(left).collect();
        (lang == "en").then(|| split_word(&capital, pieces)).flatten().or_else(|| split_word(word, pieces))
    };
    let Some(own) = pieces_of(name) else { return vec![] };
    let calls = if lang == "en" { ["hey", "hello", "okay"] } else { ["привет", "эй", "слушай"] };
    let after = calls.iter().filter_map(|c| pieces_of(c)).map(|c| format!("{c} {own}"));
    [own.clone()].into_iter().chain(after).collect()
}

/// The speech model.
pub trait Ears {
    /// -> true at the end of a phrase
    fn feed(&mut self, chunk: &[i16]) -> bool;
    fn words(&self) -> Vec<String>;
    fn reset(&mut self);
    /// the words including the last moment of sound; starts anew
    fn finish(&mut self) -> Vec<String> {
        self.feed(&[0; RATE]); // a second of quiet pushes the last word out; the English model needs more than half
        let words = self.words();
        self.reset();
        words
    }
    fn replay(&mut self, chunks: &VecDeque<Vec<i16>>) {
        for c in chunks {
            self.feed(c);
        }
    }
}

#[derive(Debug, PartialEq, Clone)]
pub enum Heard {
    /// he was called: he flies over and listens
    Wake,
    /// the request: its sound and what the model made of it
    Request { sound: Vec<i16>, text: String },
    /// called, but nothing was said
    Silence,
    /// training: how this voice says the name (None: too different)
    Learned { variant: Option<String>, left: u32 },
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub enum State {
    Idle,
    Request,
    Train,
    Paused,
}

fn rms(chunk: &[i16]) -> f64 {
    if chunk.is_empty() {
        return 0.0;
    }
    (chunk.iter().map(|&x| f64::from(x) * f64::from(x)).sum::<f64>() / chunk.len() as f64).sqrt()
}

pub struct Listener<E: Ears> {
    pub ears: E,
    pub name: String,
    pub lang: String,
    pub variants: Vec<String>,
    pub state: State,
    train_left: u32,
    levels: VecDeque<f64>,      // 5 s: how loud the room is
    before: VecDeque<Vec<i16>>, // the sound just before speech starts
    called: f64,                // seconds since a lone call word ("эй" ... "Асми" with a pause)
    call: Vec<String>,
    phrase: Vec<(Vec<i16>, f64)>,
    hits: u32,
    asleep: bool,
    quiet: f64,
    // the request
    gate: f64,
    frames: Vec<Vec<i16>>,
    heard: Vec<String>,
    time: f64,
    speech: f64,
}

impl<E: Ears> Listener<E> {
    pub fn new(ears: E, name: &str, lang: &str, variants: Vec<String>) -> Self {
        let mut l = Self {
            ears, name: name.into(), lang: lang.into(), variants, state: State::Idle, train_left: 0, levels: VecDeque::new(), before: VecDeque::new(),
            called: 99.0, call: vec![], phrase: vec![], hits: 0, asleep: true, quiet: 0.0, gate: 0.0, frames: vec![], heard: vec![], time: 0.0, speech: 0.0,
        };
        l.set_state(State::Idle);
        l
    }

    pub fn set_state(&mut self, state: State) {
        self.state = state;
        self.ears.reset();
        self.phrase.clear();
        (self.hits, self.asleep, self.quiet) = (0, true, 0.0);
    }

    pub fn train(&mut self, times: u32) {
        self.train_left = times;
        self.set_state(State::Train);
    }

    fn noise(&self) -> f64 {
        let mut s: Vec<f64> = self.levels.iter().copied().collect();
        s.sort_by(f64::total_cmp);
        s.get(s.len() / 5).copied().unwrap_or(0.0)
    }

    fn find(&self, words: &[String], strict: bool) -> Option<usize> {
        find_wake(words, &self.name, &self.variants, strict, &self.lang)
    }

    fn calling(&self) -> Vec<String> {
        if self.called < 2.0 { self.call.clone() } else { vec![] }
    }

    pub fn feed(&mut self, chunk: &[i16]) -> Option<Heard> {
        let level = rms(chunk);
        self.levels.push_back(level);
        if self.levels.len() > 50 {
            self.levels.pop_front();
        }
        match self.state {
            State::Paused => return None,
            State::Request => return self.request(chunk, level),
            State::Idle | State::Train => {}
        }
        // an almost silent room costs nothing: the recogniser only works while there is sound
        if level > (self.noise() * 1.5).max(60.0) {
            self.quiet = 0.0;
            if self.asleep {
                self.asleep = false;
                for c in &self.before {
                    self.ears.feed(c);
                    self.phrase.push((c.clone(), 0.0));
                }
            }
        } else {
            self.quiet += STEP_S;
        }
        self.before.push_back(chunk.into());
        if self.before.len() > 6 {
            self.before.pop_front();
        }
        self.called += STEP_S;
        if self.asleep {
            return None;
        }
        self.phrase.push((chunk.into(), level));
        if self.ears.feed(chunk) || self.quiet >= 1.0 - 1e-9 {
            let words = self.ears.finish();
            let heard = self.phrase_end(words);
            if !self.asleep || self.state == State::Request {
                self.ears.replay(&self.before); // somebody may have begun to speak in this very moment
            }
            return heard;
        }
        if self.state == State::Idle {
            let before = self.calling();
            let words = [before.clone(), self.ears.words()].concat();
            let after = if words.len() > before.len() { self.find(&words, true) } else { None };
            self.hits = if after.is_some() { self.hits + 1 } else { 0 };
            if let (true, Some(after)) = (self.hits >= 2, after) {
                return Some(self.wake(vec![], words.len() - after)); // two guesses in a row: no need to wait for the end of the phrase
            }
        }
        None
    }

    /// A finished phrase: is it for us?
    fn phrase_end(&mut self, words: Vec<String>) -> Option<Heard> {
        let phrase = std::mem::take(&mut self.phrase);
        (self.hits, self.asleep) = (0, self.quiet >= 1.0 - 1e-9);
        if words.is_empty() {
            return None;
        }
        let words = [self.calling(), words].concat();
        if words.iter().all(|w| is_call(&norm(w)) || is_soft(&norm(w))) {
            (self.called, self.call) = (0.0, words[words.len() - 1..].to_vec());
            return None;
        }
        self.called = 99.0;
        if self.state == State::Train {
            let variant = learn(&words, &self.name, &self.lang);
            if let Some(v) = &variant {
                self.train_left = self.train_left.saturating_sub(1);
                if !self.variants.contains(v) {
                    self.variants.push(v.clone());
                }
            }
            if self.train_left == 0 {
                self.set_state(State::Paused);
            }
            return Some(Heard::Learned { variant, left: self.train_left });
        }
        let after = self.find(&words, false)?;
        self.phrase = phrase;
        let rest = words.len() - after;
        Some(self.wake(words, rest))
    }

    /// heard: the finished phrase, or nothing while it still goes on; rest: words after the name so far
    fn wake(&mut self, heard: Vec<String>, rest: usize) -> Heard {
        let mut loud: Vec<f64> = self.phrase.iter().map(|p| p.1).collect();
        loud.sort_by(f64::total_cmp);
        let voice = loud.get(loud.len() * 4 / 5).copied().unwrap_or(0.0); // how loud the caller is
        // speech = clearly above the room and not much quieter than the voice that called
        self.gate = (self.noise() * 1.8).max(voice * 0.3).min(voice * 0.6).max(150.0);
        let from = self.phrase.len().saturating_sub(60);
        self.frames = self.phrase[from..].iter().map(|p| p.0.clone()).collect();
        self.state = State::Request;
        (self.time, self.speech) = (0.0, if rest > 0 { 0.5 } else { 0.0 });
        self.quiet = if heard.is_empty() { 0.0 } else { 0.5 };
        self.heard = heard;
        Heard::Wake
    }

    fn request(&mut self, chunk: &[i16], level: f64) -> Option<Heard> {
        self.frames.push(chunk.into());
        self.time += STEP_S;
        if level > self.gate {
            self.speech += STEP_S;
            self.quiet = 0.0;
        } else {
            self.quiet += STEP_S;
        }
        self.ears.feed(chunk); // in one piece: a new start at a pause would swallow the first words after it
        if self.quiet >= END_SILENCE_S - 1e-9 || self.time >= MAX_S - 1e-9 {
            let so_far = [self.heard.clone(), self.ears.words()].concat();
            let spoke = self.speech >= 0.6 - 1e-9 || so_far.len() > self.find(&so_far, false).unwrap_or(so_far.len());
            if spoke || self.time >= NO_SPEECH_S - 1e-9 {
                return Some(self.end(spoke));
            }
        }
        None
    }

    fn end(&mut self, spoke: bool) -> Heard {
        let words = self.ears.finish();
        self.heard.extend(words);
        let after = self.find(&self.heard, false).unwrap_or(0);
        let text = self.heard[after..].join(" ");
        let sound = std::mem::take(&mut self.frames).concat();
        self.set_state(State::Paused); // he says "go on" when the answer is done
        if spoke { Heard::Request { sound, text } } else { Heard::Silence }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn w(s: &str) -> Vec<String> {
        s.split_whitespace().map(Into::into).collect()
    }
    fn wake(s: &str, name: &str) -> Option<usize> {
        find_wake(&w(s), name, &[], false, "ru")
    }

    /// The very examples of the GNOME version, with the answers its code gives (tools/wake-cases.py writes them).
    #[test]
    fn same_as_on_linux() {
        let cases: serde_json::Value = serde_json::from_str(include_str!("../../tests/wake-cases.json")).unwrap();
        let cases = cases.as_array().unwrap();
        assert!(cases.len() > 300);
        for c in cases {
            let text = |k: &str| c[k].as_str().unwrap().to_string();
            let variants: Vec<String> = c["variants"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().into()).collect();
            let strict = c["strict"].as_bool().unwrap();
            let got = find_wake(&w(&text("words")), &text("name"), &variants, strict, &text("lang"));
            assert_eq!(got, c["after"].as_u64().map(|n| n as usize), "{c}");
            assert_eq!(learn(&w(&text("words")), &text("name"), &text("lang")), c["learned"].as_str().map(Into::into), "{c}");
            assert_eq!(in_script(&text("name"), &text("lang")), text("script"), "{c}");
        }
    }

    #[test]
    fn whole_words_only() {
        assert_eq!(wake("эй бу включи музыку", "Бу"), Some(2));
        for t in ["эй будь добр", "будильник поставь", "привет боря", "слушай бухгалтер звонил"] {
            assert_eq!(wake(t, "Бу"), None, "{t}");
        }
    }

    #[test]
    fn hints() {
        let pieces: HashSet<String> = ["\u{2581}", "\u{2581}при", "ве", "т", "в", "е", "\u{2581}а", "с", "ми", "\u{2581}э", "й"].map(String::from).into();
        assert_eq!(name_hints("асми", "ru", &pieces), ["\u{2581}а с ми", "\u{2581}при ве т \u{2581}а с ми", "\u{2581}э й \u{2581}а с ми"]);
        assert!(name_hints("бу", "ru", &pieces).is_empty());
        let mut english: HashSet<String> = ["\u{2581}C", "as", "per", "\u{2581}c", "\u{2581}He", "y", "\u{2581}h", "e"].map(String::from).into();
        assert_eq!(name_hints("casper", "en", &english), ["\u{2581}C as per", "\u{2581}He y \u{2581}C as per"]);
        english.remove("\u{2581}C");
        assert_eq!(name_hints("casper", "en", &english), ["\u{2581}c as per", "\u{2581}He y \u{2581}c as per"]);
        assert!(name_hints("щука", "ru", &pieces).is_empty());
    }

    /// Stands in for the model: a phrase ends with these words when the sound reaches that chunk.
    struct Fake {
        finals: HashMap<u32, &'static str>,
        n: u32,
        last: Vec<String>,
    }
    impl Ears for Fake {
        fn feed(&mut self, _: &[i16]) -> bool {
            self.n += 1;
            self.last = w(self.finals.get(&self.n).unwrap_or(&""));
            !self.last.is_empty()
        }
        fn words(&self) -> Vec<String> {
            vec![]
        }
        fn reset(&mut self) {
            self.last.clear();
        }
        fn finish(&mut self) -> Vec<String> {
            self.last.clone()
        }
        fn replay(&mut self, _: &VecDeque<Vec<i16>>) {}
    }
    fn ear(name: &str, finals: &[(u32, &'static str)]) -> Listener<Fake> {
        Listener::new(Fake { finals: finals.iter().copied().collect(), n: 0, last: vec![] }, name, "ru", vec![])
    }
    fn tone(level: i16, seconds: f64) -> Vec<Vec<i16>> {
        vec![[level, -level].repeat(CHUNK / 2); (seconds * 10.0).round() as usize]
    }
    fn run(l: &mut Listener<Fake>, sound: Vec<Vec<i16>>) -> Vec<(f64, &'static str)> {
        let kind = |h| match h {
            Heard::Wake => "wake",
            Heard::Request { .. } => "request",
            Heard::Silence => "silence",
            Heard::Learned { .. } => "learned",
        };
        sound.iter().enumerate().filter_map(|(i, c)| l.feed(c).map(|h| (i as f64 / 10.0, kind(h)))).collect()
    }

    #[test]
    fn request_ends_soon_after_speech_even_in_a_loud_room() {
        for room in [20, 700] {
            let sound = [tone(room, 2.0), tone(4000, 1.0), tone(room, 0.6), tone(4000, 2.0), tone(room, 8.0)].concat();
            let ev = run(&mut ear("Бу", &[(22, "эй бу")]), sound);
            assert_eq!(ev.iter().map(|e| e.1).collect::<Vec<_>>(), ["wake", "request"], "{room}");
            assert!(ev[1].0 <= 6.6, "{ev:?}"); // speech ended at 5.6 s
        }
    }

    #[test]
    fn silence_after_the_call() {
        let ev = run(&mut ear("Бу", &[(15, "эй бу")]), [tone(20, 1.0), tone(4000, 1.0), tone(20, 9.0)].concat());
        assert_eq!(ev.iter().map(|e| e.1).collect::<Vec<_>>(), ["wake", "silence"]);
    }

    #[test]
    fn pause_between_the_call_and_the_name() {
        let ev = run(&mut ear("Асми", &[(10, "эй"), (20, "асме"), (60, "эй"), (90, "асму")]), [tone(20, 2.0), tone(4000, 2.5)].concat());
        assert_eq!(ev.iter().map(|e| e.1).collect::<Vec<_>>(), ["wake"]);
    }

    #[test]
    fn quiet_room_does_not_run_the_recogniser() {
        let mut l = ear("Бу", &[]);
        run(&mut l, tone(20, 30.0));
        assert_eq!(l.ears.n, 0);
    }

    #[test]
    fn training() {
        let mut l = ear("Асми", &[(10, "привет астме"), (30, "какая погода на улице"), (50, "эй а сне")]);
        l.train(2);
        let sound = [tone(20, 1.0), tone(4000, 6.0)].concat();
        let got: Vec<_> = sound.iter().filter_map(|c| l.feed(c)).collect();
        let learned = |v: Option<&str>, left| Heard::Learned { variant: v.map(Into::into), left };
        assert_eq!(got, [learned(Some("астме"), 1), learned(None, 1), learned(Some("асне"), 0)]);
        assert_eq!((l.state, l.variants), (State::Paused, w("астме асне")));
    }
}
