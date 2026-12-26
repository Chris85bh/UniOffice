use std::env;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};

use serde::{Deserialize, Serialize};

fn default_true() -> bool {
    true
}

fn default_auto_save_interval() -> u32 {
    60
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    /// Merge newly opened files into the existing window as tabs (default: true)
    #[serde(default = "default_true")]
    pub merge_windows: bool,

    /// Default directory for saving documents (empty = system default)
    #[serde(default)]
    pub default_save_dir: String,

    /// Confirm before closing a tab with unsaved changes
    #[serde(default = "default_true")]
    pub confirm_close_dirty: bool,

    /// Remember recently opened files
    #[serde(default = "default_true")]
    pub remember_recent: bool,

    /// Automatically save files that already have a disk path
    #[serde(default)]
    pub auto_save: bool,

    /// Auto-save interval in seconds
    #[serde(default = "default_auto_save_interval")]
    pub auto_save_interval_sec: u32,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            merge_windows: true,
            default_save_dir: default_documents_dir(),
            confirm_close_dirty: true,
            remember_recent: true,
            auto_save: false,
            auto_save_interval_sec: 60,
        }
    }
}

/// Returns the user's Documents folder if it exists, otherwise empty string.
pub fn default_documents_dir() -> String {
    if let Ok(profile) = env::var("USERPROFILE") {
        let docs = PathBuf::from(profile).join("Documents");
        if docs.is_dir() {
            return docs.to_string_lossy().to_string();
        }
    }
    if let Ok(home) = env::var("HOME") {
        let docs = PathBuf::from(home).join("Documents");
        if docs.is_dir() {
            return docs.to_string_lossy().to_string();
        }
    }
    String::new()
}

/// Returns `%APPDATA%\UniOffice` (creating it if needed).
pub fn app_data_dir() -> PathBuf {
    let base = env::var("APPDATA")
        .map(PathBuf::from)
        .or_else(|_| env::var("USERPROFILE").map(|p| PathBuf::from(p).join(".unioffice")))
        .or_else(|_| env::current_exe().map(|p| p.parent().unwrap_or(p.as_path()).to_path_buf()))
        .unwrap_or_else(|_| PathBuf::from("."));

    let dir = base.join("UniOffice");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub const DEFAULT_WINDOW_WIDTH: f64 = 1360.0;
pub const DEFAULT_WINDOW_HEIGHT: f64 = 860.0;
pub const MIN_WINDOW_WIDTH: f64 = 900.0;
pub const MIN_WINDOW_HEIGHT: f64 = 600.0;
const MAX_WINDOW_DIMENSION: f64 = 10000.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    #[serde(default = "default_window_width")]
    pub width: f64,
    #[serde(default = "default_window_height")]
    pub height: f64,
    #[serde(default)]
    pub x: Option<i32>,
    #[serde(default)]
    pub y: Option<i32>,
    #[serde(default)]
    pub maximized: bool,
}

fn default_window_width() -> f64 {
    DEFAULT_WINDOW_WIDTH
}

fn default_window_height() -> f64 {
    DEFAULT_WINDOW_HEIGHT
}

impl Default for WindowState {
    fn default() -> Self {
        Self {
            width: DEFAULT_WINDOW_WIDTH,
            height: DEFAULT_WINDOW_HEIGHT,
            x: None,
            y: None,
            maximized: false,
        }
    }
}

impl WindowState {
    pub fn sanitized(mut self) -> Self {
        self.width = if self.width.is_finite() {
            self.width
                .round()
                .clamp(MIN_WINDOW_WIDTH, MAX_WINDOW_DIMENSION)
        } else {
            DEFAULT_WINDOW_WIDTH
        };
        self.height = if self.height.is_finite() {
            self.height
                .round()
                .clamp(MIN_WINDOW_HEIGHT, MAX_WINDOW_DIMENSION)
        } else {
            DEFAULT_WINDOW_HEIGHT
        };
        match (self.x, self.y) {
            (Some(x), Some(y)) if x > -30000 && y > -30000 => {}
            _ => {
                self.x = None;
                self.y = None;
            }
        }
        self
    }

    pub fn load() -> Self {
        let path = window_state_file_path();
        fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<WindowState>(&raw).ok())
            .unwrap_or_default()
            .sanitized()
    }

    pub fn save(&self) -> Result<(), String> {
        let clean = self.clone().sanitized();
        let path = window_state_file_path();
        let json = serde_json::to_string_pretty(&clean)
            .map_err(|e| format!("Failed to serialize window state: {}", e))?;
        fs::write(&path, json).map_err(|e| format!("Failed to save window state: {}", e))
    }
}

pub fn settings_file_path() -> PathBuf {
    app_data_dir().join("settings.json")
}

pub fn window_state_file_path() -> PathBuf {
    app_data_dir().join("window-state.json")
}

#[derive(Clone)]
pub struct SettingsStore {
    inner: Arc<RwLock<AppSettings>>,
}

impl SettingsStore {
    pub fn load() -> Self {
        let path = settings_file_path();
        let settings = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<AppSettings>(&raw).ok())
            .unwrap_or_default();

        Self {
            inner: Arc::new(RwLock::new(settings)),
        }
    }

    pub fn get(&self) -> AppSettings {
        self.inner
            .read()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    pub fn update(&self, mut next: AppSettings) -> Result<AppSettings, String> {
        // Clamp auto-save interval to reasonable range
        if next.auto_save_interval_sec < 10 {
            next.auto_save_interval_sec = 10;
        } else if next.auto_save_interval_sec > 3600 {
            next.auto_save_interval_sec = 3600;
        }
        next.default_save_dir = next.default_save_dir.trim().to_string();

        if let Ok(mut guard) = self.inner.write() {
            *guard = next.clone();
        }

        let path = settings_file_path();
        let json = serde_json::to_string_pretty(&next)
            .map_err(|e| format!("Failed to serialize settings: {}", e))?;
        fs::write(&path, json).map_err(|e| format!("Failed to save settings: {}", e))?;
        Ok(next)
    }
}
