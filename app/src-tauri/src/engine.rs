//! Speech recognition on this computer (sherpa-onnx), with the same small models the GNOME version uses.
//! A model is loaded from the internet once, when the voice is switched on, and checked before it is used.
use crate::hear::{self, Ears, RATE};
use sha2::{Digest, Sha256};
use sherpa_onnx::{OnlineRecognizer, OnlineRecognizerConfig, OnlineStream};
use std::{
    collections::HashSet,
    fs, io,
    path::{Path, PathBuf},
};

/// the archive and its SHA-256, as in install.sh
pub fn archive(lang: &str) -> (&'static str, &'static str) {
    if lang == "en" {
        ("sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06.tar.bz2", "c8676e5ff9ac2a85296e53ee0fd4d5fb1db6770e7a7647166eeafe349ade6834")
    } else {
        ("sherpa-onnx-streaming-zipformer-small-ru-vosk-int8-2025-08-16.tar.bz2", "6ba68a01ff3c5445aaf2d61e9b97b026f1149dcc9049d11af3f44f55176341d8")
    }
}

pub fn installed(dir: &Path) -> bool {
    dir.join("tokens.txt").is_file()
}

/// Only the model itself is taken out, and the folder appears in one move, whole.
pub fn unpack(data: &[u8], sha256: &str, dir: &Path) -> Result<(), String> {
    let sum: String = Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect();
    if sum != sha256 {
        return Err("the voice model is damaged or was changed".into());
    }
    let tmp = dir.with_extension("new");
    let clean = |d: &Path| if d.exists() { fs::remove_dir_all(d) } else { Ok(()) };
    let all = || -> io::Result<()> {
        clean(&tmp)?;
        fs::create_dir_all(&tmp)?;
        for entry in tar::Archive::new(bzip2::read::BzDecoder::new(data)).entries()? {
            let mut e = entry?;
            let path = e.path()?.into_owned();
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_string();
            if e.header().entry_type().is_file() && path.components().count() == 2 && (name.ends_with(".onnx") || name == "tokens.txt") {
                io::copy(&mut e, &mut fs::File::create(tmp.join(name))?)?;
            }
        }
        clean(dir)?;
        fs::rename(&tmp, dir)
    };
    all().map_err(|e| e.to_string())
}

pub struct Model {
    rec: OnlineRecognizer,
    stream: OnlineStream,
}

impl Model {
    /// The model is told to expect the name after a call word; unknown names are heard far better so.
    pub fn open(dir: &Path, name: &str, lang: &str) -> Result<Self, String> {
        let files: Vec<PathBuf> = fs::read_dir(dir).map_err(|e| e.to_string())?.filter_map(|f| f.ok().map(|f| f.path())).collect();
        let one = |start: &str| {
            let hit = files.iter().find(|p| p.file_name().is_some_and(|n| n.to_string_lossy().starts_with(start)));
            hit.map(|p| p.to_string_lossy().into_owned()).ok_or(format!("no {start} in the voice model"))
        };
        let tokens = one("tokens.txt")?;
        let text = fs::read_to_string(&tokens).map_err(|e| e.to_string())?;
        let pieces: HashSet<String> = text.lines().filter_map(|l| l.split_whitespace().next().map(Into::into)).collect();
        let mut c = OnlineRecognizerConfig::default();
        c.model_config.transducer.encoder = Some(one("encoder")?);
        c.model_config.transducer.decoder = Some(one("decoder")?);
        c.model_config.transducer.joiner = Some(one("joiner")?);
        c.model_config.tokens = Some(tokens);
        c.model_config.num_threads = 1;
        c.enable_endpoint = true;
        (c.rule1_min_trailing_silence, c.rule2_min_trailing_silence, c.rule3_min_utterance_length) = (1.2, 0.7, 12.0);
        c.decoding_method = Some("greedy_search".into());
        let hints = hear::name_hints(&hear::in_script(name, lang), lang, &pieces);
        if !hints.is_empty() {
            c.decoding_method = Some("modified_beam_search".into());
            c.max_active_paths = 4;
            c.hotwords_score = 1.5;
            c.hotwords_buf = Some((hints.join("\n") + "\n").into_bytes());
        }
        let rec = OnlineRecognizer::create(&c).ok_or("the voice model does not open")?;
        let stream = rec.create_stream();
        Ok(Self { rec, stream })
    }
}

impl Ears for Model {
    fn feed(&mut self, chunk: &[i16]) -> bool {
        let sound: Vec<f32> = chunk.iter().map(|&x| f32::from(x) / 32768.0).collect();
        self.stream.accept_waveform(RATE as i32, &sound);
        while self.rec.is_ready(&self.stream) {
            self.rec.decode(&self.stream);
        }
        self.rec.is_endpoint(&self.stream)
    }
    fn words(&self) -> Vec<String> {
        let text = self.rec.get_result(&self.stream).map(|r| r.text.to_lowercase()).unwrap_or_default();
        text.split_whitespace().map(Into::into).collect()
    }
    fn reset(&mut self) {
        self.stream = self.rec.create_stream();
    }
}

/// 16 kHz, one channel: what the AI services take.
pub fn wav(sound: &[i16]) -> Vec<u8> {
    let (bytes, rate) = (sound.len() as u32 * 2, RATE as u32);
    let mut out = Vec::with_capacity(44 + sound.len() * 2);
    out.extend(b"RIFF");
    out.extend((36 + bytes).to_le_bytes());
    out.extend(b"WAVEfmt ");
    out.extend(16u32.to_le_bytes());
    out.extend([1u16, 1].iter().flat_map(|x| x.to_le_bytes())); // plain samples, one channel
    out.extend([rate, rate * 2].iter().flat_map(|x| x.to_le_bytes()));
    out.extend([2u16, 16].iter().flat_map(|x| x.to_le_bytes()));
    out.extend(b"data");
    out.extend(bytes.to_le_bytes());
    out.extend(sound.iter().flat_map(|x| x.to_le_bytes()));
    out
}
