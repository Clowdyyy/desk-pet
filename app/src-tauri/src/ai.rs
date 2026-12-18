//! Questions go out from here and not from the pages: the key stays in this part of the app, and each
//! key is only ever sent to the address of its own service, never after a redirect.
use crate::store;
use serde::Serialize;
use serde_json::Value;
use std::{fs, net::IpAddr, path::PathBuf, time::Duration};
use tauri::{AppHandle, Manager, State};

pub struct Client(reqwest::Client);

impl Default for Client {
    fn default() -> Self {
        let c = reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).user_agent("desk-pet").build();
        Self(c.expect("no network client"))
    }
}

impl Client {
    pub fn get(&self, url: &str) -> reqwest::RequestBuilder {
        self.0.get(url)
    }
}

struct Service {
    url: &'static str,
    seconds: u64,
    keyless: bool,
}

fn service(ai: &str) -> Option<Service> {
    let (url, seconds, keyless) = match ai {
        "gemini" => ("https://generativelanguage.googleapis.com/v1beta", 15, false),
        "claude" => ("https://api.anthropic.com/v1", 40, false),
        "openai" => ("https://api.openai.com/v1", 40, false),
        "openrouter" => ("https://openrouter.ai/api/v1", 40, false),
        "groq" => ("https://api.groq.com/openai/v1", 40, false),
        "ollama" => ("http://localhost:11434/v1", 120, true),
        "custom" => ("", 60, true),
        _ => return None,
    };
    Some(Service { url, seconds, keyless })
}

/// Keys and questions travel over https, or over http inside the home network.
fn safe_url(url: &str) -> Option<String> {
    let u = reqwest::Url::parse(url.trim().trim_end_matches('/')).ok()?;
    let host = u.host_str()?.trim_matches(['[', ']']).to_string();
    let near = match host.parse::<IpAddr>() {
        Ok(IpAddr::V4(a)) => a.is_private() || a.is_loopback() || a.is_link_local(),
        Ok(IpAddr::V6(a)) => a.is_loopback() || (a.segments()[0] & 0xfe00) == 0xfc00,
        Err(_) => host == "localhost" || host.ends_with(".local"),
    };
    let plain = u.username().is_empty() && u.password().is_none() && u.query().is_none() && u.fragment().is_none();
    (plain && (u.scheme() == "https" || u.scheme() == "http" && near)).then(|| u.as_str().trim_end_matches('/').to_string())
}

fn key_path(app: &AppHandle, ai: &str) -> Option<PathBuf> {
    service(ai).map(|_| store::dir(app).join("keys").join(format!("{ai}.key")))
}

fn key(app: &AppHandle, ai: &str) -> Option<String> {
    let k = fs::read_to_string(key_path(app, ai)?).ok()?.trim().to_string();
    (!k.is_empty()).then_some(k)
}

#[tauri::command]
pub fn key_has(app: AppHandle, ai: String) -> bool {
    key(&app, &ai).is_some()
}

/// An empty key removes the saved one.
#[tauri::command]
pub fn key_set(app: AppHandle, ai: String, key: String) -> Result<(), String> {
    let path = key_path(&app, &ai).ok_or("no such service")?;
    let key = key.trim();
    if key.is_empty() {
        return match fs::remove_file(path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        };
    }
    if !key.chars().all(|c| c.is_ascii_graphic()) {
        return Err("not a key".into());
    }
    store::write_private(&path, key).map_err(|e| e.to_string())
}

#[derive(Serialize)]
pub struct Answer {
    status: u16,
    body: String,
}

/// body: a question; without it a check (GET). The error is a word that errorReply() in asklogic.js knows.
#[tauri::command]
pub async fn ai_send(app: AppHandle, client: State<'_, Client>, ai: String, path: String, body: Option<Value>, beta: Option<String>) -> Result<Answer, String> {
    let s = service(&ai).ok_or("http")?;
    let key = key(&app, &ai);
    if key.is_none() && !s.keyless {
        return Err("nokey".into());
    }
    let base = if ai == "custom" {
        let url = app.state::<store::Settings>().0.lock().unwrap().get("aiUrl").and_then(Value::as_str).unwrap_or("").to_string();
        safe_url(&url).ok_or("badurl")?
    } else {
        s.url.to_string()
    };
    if !path.starts_with('/') || path.contains("..") {
        return Err("badurl".into());
    }
    let url = format!("{base}{path}");
    let mut r = if body.is_some() { client.0.post(url) } else { client.0.get(url) };
    r = r.timeout(Duration::from_secs(if body.is_some() { s.seconds } else { 12 }));
    if let Some(k) = key {
        r = match ai.as_str() {
            "gemini" => r.header("x-goog-api-key", k),
            "claude" => r.header("x-api-key", k),
            _ => r.bearer_auth(k),
        };
    }
    if ai == "claude" {
        r = r.header("anthropic-version", "2026-10-21");
        if let Some(b) = beta {
            r = r.header("anthropic-beta", b);
        }
    }
    if let Some(b) = body {
        r = r.json(&b);
    }
    let kind = |e: reqwest::Error| if e.is_timeout() { "slow" } else { "net" }.to_string();
    let resp = r.send().await.map_err(kind)?;
    let status = resp.status().as_u16();
    Ok(Answer { status, body: resp.text().await.map_err(kind)? })
}

#[cfg(test)]
mod tests {
    use super::safe_url;

    #[test]
    fn keys_do_not_travel_in_the_open() {
        for ok in ["https://ai.example.com/v1/", "http://localhost:1234/v1", "http://192.168.1.5:8080", "http://box.local/v1", "http://[::1]:80/v1"] {
            assert!(safe_url(ok).is_some(), "{ok}");
        }
        for bad in ["http://example.com/v1", "ftp://localhost", "", "localhost:1234", "https://user:pw@example.com", "http://8.8.8.8", "http://localhost.evil.com"] {
            assert!(safe_url(bad).is_none(), "{bad}");
        }
        assert_eq!(safe_url(" https://ai.example.com/v1/ ").unwrap(), "https://ai.example.com/v1");
    }
}
