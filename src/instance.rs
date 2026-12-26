use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::Command;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::settings::app_data_dir;

#[derive(Debug, Serialize, Deserialize)]
struct InstanceInfo {
    port: u16,
    token: String,
    pid: u32,
}

#[derive(Debug, Serialize, Deserialize)]
struct IpcMessage {
    token: String,
    files: Vec<String>,
    focus: bool,
}

fn instance_file_path() -> PathBuf {
    app_data_dir().join("instance.json")
}

/// Attempts to forward files (and focus request) to an already-running UniOffice instance.
/// Returns `true` if an existing instance accepted the message.
pub fn try_forward_to_existing(files: &[String]) -> bool {
    let path = instance_file_path();
    let Ok(raw) = fs::read_to_string(&path) else {
        return false;
    };
    let Ok(info) = serde_json::from_str::<InstanceInfo>(&raw) else {
        return false;
    };

    let addr: SocketAddr = ([127, 0, 0, 1], info.port).into();
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(350)) else {
        return false;
    };

    let _ = stream.set_read_timeout(Some(Duration::from_millis(600)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(600)));

    let msg = IpcMessage {
        token: info.token,
        files: files.to_vec(),
        focus: true,
    };
    let Ok(mut line) = serde_json::to_string(&msg) else {
        return false;
    };
    line.push('\n');

    if stream.write_all(line.as_bytes()).is_err() {
        return false;
    }
    let _ = stream.flush();

    let mut reader = BufReader::new(stream);
    let mut resp = String::new();
    if reader.read_line(&mut resp).is_ok() && resp.trim() == "OK" {
        return true;
    }
    false
}

/// Guard that cleans up `instance.json` when the primary instance exits.
pub struct InstanceServerGuard {
    token: String,
}

impl Drop for InstanceServerGuard {
    fn drop(&mut self) {
        let path = instance_file_path();
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(info) = serde_json::from_str::<InstanceInfo>(&raw) {
                if info.token == self.token {
                    let _ = fs::remove_file(&path);
                }
            }
        }
    }
}

/// Starts a background localhost TCP listener so future UniOffice invocations can
/// forward files to this window when `merge_windows` is enabled.
pub fn start_instance_server<F>(on_files: F) -> Option<InstanceServerGuard>
where
    F: Fn(Vec<String>) + Send + 'static,
{
    let listener = TcpListener::bind("127.0.0.1:0").ok()?;
    let port = listener.local_addr().ok()?.port();
    let pid = std::process::id();
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let token = format!("{}-{}", pid, nanos);

    let info = InstanceInfo {
        port,
        token: token.clone(),
        pid,
    };
    if let Ok(json) = serde_json::to_string(&info) {
        let _ = fs::write(instance_file_path(), json);
    }

    let expected_token = token.clone();
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(600)));
            let _ = stream.set_write_timeout(Some(Duration::from_millis(600)));

            let mut reader = BufReader::new(&stream);
            let mut line = String::new();
            if reader.read_line(&mut line).is_ok() {
                if let Ok(msg) = serde_json::from_str::<IpcMessage>(line.trim()) {
                    if msg.token == expected_token {
                        on_files(msg.files);
                        let mut writer = &stream;
                        let _ = writer.write_all(b"OK\n");
                        let _ = writer.flush();
                    }
                }
            }
        }
    });

    Some(InstanceServerGuard { token })
}

/// Spawns a new independent UniOffice window to open the given file path.
pub fn spawn_new_window_with_file(file_path: Option<&str>) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| format!("无法获取程序路径: {}", e))?;
    let mut cmd = Command::new(exe);
    cmd.arg("--new-window");
    if let Some(p) = file_path {
        if !p.is_empty() {
            cmd.arg(p);
        }
    }
    cmd.spawn()
        .map(|_| ())
        .map_err(|e| format!("无法启动新窗口: {}", e))
}
