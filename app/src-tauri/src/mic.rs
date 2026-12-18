//! The microphone. A Bluetooth headset is left alone: while its microphone is open, its sound drops to the
//! quality of a phone call. He takes the system's default microphone, or else a built-in or USB one.
use crate::hear::RATE;
use cpal::{
    traits::{DeviceTrait, HostTrait, StreamTrait},
    Device, DeviceType, ErrorKind, FromSample, InterfaceType, Sample, SampleFormat, SizedSample,
};
use std::sync::mpsc::Sender;

pub enum Sound {
    Some(Vec<f32>),
    Lost,
}

/// On macOS a Bluetooth device is known by its address, "AA-BB-CC-DD-EE-FF:input".
fn is_bluetooth_id(id: &str) -> bool {
    id.split([':', ',']).any(|part| {
        let p: Vec<&str> = part.split('-').collect();
        p.len() == 6 && p.iter().all(|x| x.len() == 2 && x.chars().all(|c| c.is_ascii_hexdigit()))
    })
}

fn bluetooth(d: &Device) -> bool {
    let Ok(about) = d.description() else { return true };
    let name = about.name().to_lowercase();
    // Windows names the connection of a hands-free microphone in a way the library does not know
    let headset = matches!(about.device_type(), DeviceType::Headset | DeviceType::Headphones | DeviceType::Handset);
    about.interface_type() == InterfaceType::Bluetooth
        || headset && about.interface_type() == InterfaceType::Unknown
        || ["hands-free", "handsfree", "airpods", "bluetooth"].iter().any(|w| name.contains(w))
        || cfg!(target_os = "macos") && d.id().is_ok_and(|i| is_bluetooth_id(&i.to_string()))
}

fn name(d: &Device) -> String {
    d.description().map(|a| a.name().to_string()).unwrap_or_default()
}

/// A real device, never "whatever is the default": that one would follow the system into a headset.
fn choose() -> Option<Device> {
    let host = cpal::default_host();
    let usual = host.default_input_device().map(|d| name(&d)).unwrap_or_default();
    let mut all: Vec<Device> = host.input_devices().ok()?.filter(|d| !bluetooth(d)).collect();
    if let Some(i) = all.iter().position(|d| name(d) == usual) {
        return Some(all.swap_remove(i));
    }
    let virtual_one = |d: &Device| d.description().is_ok_and(|a| matches!(a.interface_type(), InterfaceType::Virtual | InterfaceType::Aggregate));
    all.into_iter().find(|d| !virtual_one(d))
}

/// Which microphone he would take now.
pub fn best() -> Option<String> {
    choose().map(|d| name(&d))
}

pub struct Mic {
    pub name: String,
    pub rate: i32,
    _stream: cpal::Stream, // listens as long as it lives
}

fn listen<T: SizedSample + Send + 'static>(d: &Device, c: cpal::StreamConfig, to: Sender<Sound>) -> Result<cpal::Stream, cpal::Error>
where
    f32: FromSample<T>,
{
    let (n, lost) = (c.channels.max(1) as usize, to.clone());
    let sound = move |data: &[T], _: &cpal::InputCallbackInfo| {
        let one = data.chunks_exact(n).map(|f| f.iter().map(|&x| f32::from_sample(x)).sum::<f32>() / n as f32).collect();
        let _ = to.send(Sound::Some(one));
    };
    let trouble = move |e: cpal::Error| {
        if !matches!(e.kind(), ErrorKind::RealtimeDenied | ErrorKind::Xrun) {
            let _ = lost.send(Sound::Lost);
        }
    };
    d.build_input_stream(c, sound, trouble, None)
}

impl Mic {
    pub fn open(to: &Sender<Sound>) -> Result<Self, String> {
        let d = choose().ok_or("no microphone")?;
        let usual = d.default_input_config().map_err(|e| e.to_string())?;
        let (c, to) = (usual.config(), to.clone());
        let stream = match usual.sample_format() {
            SampleFormat::F32 => listen::<f32>(&d, c, to),
            SampleFormat::I16 => listen::<i16>(&d, c, to),
            SampleFormat::U16 => listen::<u16>(&d, c, to),
            SampleFormat::I32 => listen::<i32>(&d, c, to),
            SampleFormat::U8 => listen::<u8>(&d, c, to),
            f => return Err(format!("the microphone speaks {f}")),
        };
        let stream = stream.map_err(|e| e.to_string())?;
        stream.play().map_err(|e| e.to_string())?;
        Ok(Self { name: name(&d), rate: usual.sample_rate() as i32, _stream: stream })
    }
}

/// For the tests, when GHOSTLING_MIC names a file: silence, until somebody puts 16 kHz sound there.
pub fn from_file(path: std::path::PathBuf, to: Sender<Sound>) {
    std::thread::spawn(move || {
        let (mut left, step) = (Vec::<f32>::new(), RATE / 10);
        loop {
            if left.is_empty() {
                if let Ok(raw) = std::fs::read(&path) {
                    let _ = std::fs::remove_file(&path);
                    left = raw.chunks_exact(2).map(|b| f32::from(i16::from_le_bytes([b[0], b[1]])) / 32768.0).collect();
                }
            }
            let mut part: Vec<f32> = left.drain(..step.min(left.len())).collect();
            part.resize(step, 0.0);
            if to.send(Sound::Some(part)).is_err() {
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
    });
}

#[cfg(test)]
mod tests {
    #[test]
    fn bluetooth_addresses() {
        for (id, yes) in [("AC-DE-48-00-11-22:input", true), ("coreaudio:ac-de-48-00-11-22:input", true), ("BuiltInMicrophoneDevice", false), ("AppleUSBAudioEngine:X:Y-Z:1", false), ("", false)] {
            assert_eq!(super::is_bluetooth_id(id), yes, "{id}");
        }
    }
}
