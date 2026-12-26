use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use rfd::FileDialog;

use crate::settings::app_data_dir;

const SUPPORTED_EXTENSIONS: &[&str] = &[
    "md", "markdown", "txt", "docx", "xlsx", "xls", "csv", "pdf", "pptx", "unimind", "xmind",
    "mm", "json", "png", "jpg", "jpeg", "webp", "bmp", "svg",
];

fn allowed_paths_file() -> PathBuf {
    app_data_dir().join("allowed_paths.json")
}

fn load_persisted_paths() -> HashSet<PathBuf> {
    let path = allowed_paths_file();
    let Ok(raw) = fs::read_to_string(&path) else {
        return HashSet::new();
    };
    let Ok(list) = serde_json::from_str::<Vec<String>>(&raw) else {
        return HashSet::new();
    };
    list.into_iter().map(PathBuf::from).collect()
}

fn save_persisted_paths(paths: &HashSet<PathBuf>) {
    let list: Vec<String> = paths
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect();
    if let Ok(json) = serde_json::to_string_pretty(&list) {
        let _ = fs::write(allowed_paths_file(), json);
    }
}

fn has_supported_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| SUPPORTED_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

#[derive(Clone, Default)]
pub struct FsBridge {
    allowed_paths: Arc<Mutex<HashSet<PathBuf>>>,
}

impl FsBridge {
    pub fn new() -> Self {
        Self {
            allowed_paths: Arc::new(Mutex::new(load_persisted_paths())),
        }
    }

    pub fn allow_path(&self, path: &Path) -> Option<PathBuf> {
        let normalized = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        if let Ok(mut guard) = self.allowed_paths.lock() {
            let inserted = guard.insert(normalized.clone());
            if inserted {
                save_persisted_paths(&guard);
            }
        }
        Some(normalized)
    }

    pub fn is_allowed(&self, path: &Path) -> bool {
        let normalized = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        if let Ok(guard) = self.allowed_paths.lock() {
            guard.contains(&normalized) || guard.contains(path)
        } else {
            false
        }
    }

    pub fn open_file_dialog(&self) -> Vec<String> {
        let files = FileDialog::new()
            .set_title("打开文档 - UniOffice")
            .add_filter(
                "所有支持的文档",
                &[
                    "md", "markdown", "txt", "docx", "xlsx", "xls", "csv", "pdf", "pptx",
                    "unimind", "xmind", "mm", "json", "png", "jpg", "jpeg", "webp", "bmp", "svg",
                ],
            )
            .add_filter("Markdown", &["md", "markdown", "txt"])
            .add_filter("Word 文档", &["docx"])
            .add_filter("Excel 表格", &["xlsx", "xls", "csv"])
            .add_filter("PDF 文档", &["pdf"])
            .add_filter("PPT 演示文稿", &["pptx"])
            .add_filter("思维导图", &["unimind", "xmind", "mm", "json"])
            .add_filter("图片", &["png", "jpg", "jpeg", "webp", "bmp", "svg"])
            .pick_files();

        match files {
            Some(paths) => paths
                .into_iter()
                .filter_map(|p| {
                    self.allow_path(&p);
                    Some(p.to_string_lossy().to_string())
                })
                .collect(),
            None => Vec::new(),
        }
    }

    pub fn save_file_dialog(
        &self,
        default_name: &str,
        filter_ext: Option<&str>,
        default_dir: Option<&str>,
    ) -> Option<String> {
        let mut dialog = FileDialog::new()
            .set_title("保存文档 - UniOffice")
            .set_file_name(default_name);

        if let Some(dir) = default_dir {
            let trimmed = dir.trim();
            if !trimmed.is_empty() && Path::new(trimmed).is_dir() {
                dialog = dialog.set_directory(trimmed);
            }
        }

        if let Some(ext) = filter_ext {
            if !ext.is_empty() {
                dialog = dialog.add_filter(&format!("*.{}", ext), &[ext]);
            }
        }

        dialog.save_file().map(|p| {
            self.allow_path(&p);
            p.to_string_lossy().to_string()
        })
    }

    pub fn pick_folder_dialog(&self, default_dir: Option<&str>) -> Option<String> {
        let mut dialog = FileDialog::new().set_title("选择默认存储位置 - UniOffice");
        if let Some(dir) = default_dir {
            let trimmed = dir.trim();
            if !trimmed.is_empty() && Path::new(trimmed).is_dir() {
                dialog = dialog.set_directory(trimmed);
            }
        }
        dialog
            .pick_folder()
            .map(|p| p.to_string_lossy().to_string())
    }

    pub fn read_file(&self, path_str: &str) -> Result<Vec<u8>, String> {
        let path = Path::new(path_str);
        if !path.exists() {
            return Err(format!("文件不存在或已被移动: {}", path_str));
        }
        if !self.is_allowed(path) {
            if path.is_file() && has_supported_extension(path) {
                self.allow_path(path);
            } else {
                return Err(
                    "Access denied: file was not opened via dialog or drag-and-drop".into(),
                );
            }
        }
        fs::read(path).map_err(|e| format!("无法读取文件: {}", e))
    }

    pub fn write_file(&self, path_str: &str, data: &[u8]) -> Result<(), String> {
        let path = Path::new(path_str);
        if !self.is_allowed(path) {
            return Err("Access denied: path not authorized for writing".into());
        }
        fs::write(path, data).map_err(|e| format!("Failed to write file: {}", e))
    }
}
