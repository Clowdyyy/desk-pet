//! How much of the Claude and Codex limits is left, for the flames. The same rules as
//! desk_pet_limits.py: only reads, asks no model, and never writes or logs a token.
use crate::ai::Client;
use serde_json::{json, Value};
use std::{fs, path::{Path, PathBuf}, time::{Duration, SystemTime}};
use tauri::{AppHandle, Manager};

fn window(used: &Value, resets: i64) -> Option<Value> {
    Some(json!({"used": used.as_f64()?, "resets_at": resets}))
}

fn logs(dir: &Path, depth: u8, out: &mut Vec<(SystemTime, PathBuf)>) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if p.is_dir() && depth > 0 {
            logs(&p, depth - 1, out);
        } else if p.extension().is_some_and(|x| x == "jsonl") {
            out.extend(e.metadata().and_then(|m| m.modified()).ok().map(|t| (t, p)));
        }
    }
}

fn codex_line(line: &str) -> Option<Value> {
    let v: Value = serde_json::from_str(line).ok()?;
    let limits = &v["payload"]["rate_limits"];
    let mut out = json!({});
    for (from, to) in [("primary", "five_hour"), ("secondary", "seven_day")] {
        if let Some(w) = limits[from]["resets_at"].as_i64().and_then(|r| window(&limits[from]["used_percent"], r)) {
            out[to] = w;
        }
    }
    (!out.as_object()?.is_empty()).then_some(out)
}

fn codex(dir: &Path) -> Option<Value> {
    let mut files = Vec::new();
    logs(dir, 5, &mut files);
    files.sort();
    files.iter().rev().take(5).find_map(|(_, p)| {
        let text = String::from_utf8_lossy(&fs::read(p).ok()?).into_owned();
        text.lines().rev().filter(|l| l.contains("\"rate_limits\"")).find_map(codex_line)
    })
}

/// "2026-12-18T10:00:00.5+00:00" -> seconds since 1970
fn seconds(iso: &str) -> Option<i64> {
    let n = |a: usize, b: usize| iso.get(a..b)?.parse::<i64>().ok();
    let (y, m, d) = (n(0, 4)?, n(5, 7)?, n(8, 10)?);
    let (y2, m2) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) };
    let days = 365 * y2 + y2 / 4 - y2 / 100 + y2 / 400 + (m2 * 153 + 2) / 5 + d - 1 - 719_468;
    let tail = iso.get(19..)?.trim_start_matches(|c: char| c == '.' || c.is_ascii_digit());
    let zone = match tail.chars().next() {
        Some(sign @ ('+' | '-')) => {
            let z = tail.get(1..3)?.parse::<i64>().ok()? * 3600 + tail.get(4..6).and_then(|m| m.parse::<i64>().ok()).unwrap_or(0) * 60;
            if sign == '+' { z } else { -z }
        }
        _ => 0,
    };
    Some(days * 86400 + n(11, 13)? * 3600 + n(14, 16)? * 60 + n(17, 19)? - zone)
}

async fn claude(app: &AppHandle, file: &Path) -> Option<Value> {
    let c: Value = serde_json::from_str(&fs::read_to_string(file).ok()?).ok()?;
    let c = &c["claudeAiOauth"];
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).ok()?.as_millis() as f64;
    if c["expiresAt"].as_f64()? <= now {
        return None; // Claude Code renews it by itself
    }
    let r = app.state::<Client>().get("https://api.anthropic.com/api/oauth/usage").bearer_auth(c["accessToken"].as_str()?);
    let r = r.header("anthropic-beta", "oauth-2025-04-20").timeout(Duration::from_secs(10)).send().await.ok()?;
    let d: Value = r.error_for_status().ok()?.json().await.ok()?;
    let mut out = json!({});
    for k in ["five_hour", "seven_day"] {
        if let Some(w) = d[k]["resets_at"].as_str().and_then(seconds).and_then(|r| window(&d[k]["utilization"], r)) {
            out[k] = w;
        }
    }
    (!out.as_object()?.is_empty()).then_some(out)
}

#[tauri::command]
pub async fn limits(app: AppHandle) -> Value {
    let home = app.path().home_dir().unwrap_or_default();
    let (creds, sessions) = (home.join(".claude").join(".credentials.json"), home.join(".codex").join("sessions"));
    let found = json!({"claude": creds.is_file(), "codex": sessions.is_dir()});
    let claude = if creds.is_file() { claude(&app, &creds).await } else { None };
    let codex = tauri::async_runtime::spawn_blocking(move || codex(&sessions)).await.ok().flatten();
    json!({"detected": found, "claude": claude, "codex": codex})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_dates() {
        assert_eq!(seconds("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(seconds("2026-12-18T10:00:00+00:00"), Some(1_797_588_000));
        assert_eq!(seconds("2026-12-18T12:30:00.123456+02:30"), Some(1_797_588_000));
        assert_eq!(seconds("2024-02-29T23:59:59Z"), Some(1_709_251_199));
        assert_eq!(seconds("soon"), None);
    }

    #[test]
    fn reads_codex_lines() {
        let l = r#"{"payload":{"rate_limits":{"primary":{"used_percent":40.0,"resets_at":100},"secondary":null}}}"#;
        assert_eq!(codex_line(l), Some(json!({"five_hour": {"used": 40.0, "resets_at": 100}})));
        assert_eq!(codex_line("{}"), None);
    }
}
