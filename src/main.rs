#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod file_assoc;
mod fs_bridge;
mod instance;
mod protocol;
mod settings;

use std::borrow::Cow;
use std::path::Path;
use std::sync::{Arc, Mutex};

use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::WindowBuilder;
use wry::{DragDropEvent, WebViewBuilder};

use crate::fs_bridge::FsBridge;
use crate::settings::SettingsStore;

#[derive(Debug)]
enum UserEvent {
    OpenFiles { paths: Vec<String>, focus: bool },
}

fn main() -> wry::Result<()> {
    let settings_store = SettingsStore::load();
    let fs_bridge = FsBridge::new();
    let pending_files: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));

    let mut force_new_window = false;
    let mut cli_files: Vec<String> = Vec::new();

    // Collect files passed via command line (e.g., Windows "Open With" or double-click)
    for arg in std::env::args().skip(1) {
        if arg == "--new-window" {
            force_new_window = true;
            continue;
        }
        let p = Path::new(&arg);
        if p.exists() && p.is_file() {
            let abs = std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
            // Strip Windows verbatim prefix `\\?\` for cleaner display & compatibility
            let display_str = abs
                .to_string_lossy()
                .strip_prefix(r"\\?\")
                .map(|s| s.to_string())
                .unwrap_or_else(|| abs.to_string_lossy().to_string());
            cli_files.push(display_str);
        }
    }

    // If window merging is enabled (default), try forwarding files to an existing UniOffice window
    if !force_new_window && settings_store.get().merge_windows {
        if instance::try_forward_to_existing(&cli_files) {
            return Ok(());
        }
    }

    for file_str in &cli_files {
        let p = Path::new(file_str);
        fs_bridge.allow_path(p);
        if let Ok(mut guard) = pending_files.lock() {
            guard.push(file_str.clone());
        }
    }

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    // Start single-instance IPC listener so future file opens can merge into this window
    let ipc_proxy = event_loop.create_proxy();
    let ipc_fs = fs_bridge.clone();
    let mut instance_guard = instance::start_instance_server(move |incoming_files| {
        let allowed: Vec<String> = incoming_files
            .into_iter()
            .filter_map(|p_str| {
                let p = Path::new(&p_str);
                if p.exists() && p.is_file() {
                    ipc_fs.allow_path(p);
                    Some(p_str)
                } else {
                    None
                }
            })
            .collect();
        let _ = ipc_proxy.send_event(UserEvent::OpenFiles {
            paths: allowed,
            focus: true,
        });
    });

    let mut window_builder = WindowBuilder::new()
        .with_title("UniOffice")
        .with_inner_size(LogicalSize::new(1360.0, 860.0))
        .with_min_inner_size(LogicalSize::new(900.0, 600.0));

    #[cfg(target_os = "windows")]
    {
        use tao::platform::windows::{IconExtWindows, WindowBuilderExtWindows};
        use tao::window::Icon;

        if let Ok(icon) = Icon::from_resource(1, None) {
            window_builder = window_builder.with_window_icon(Some(icon));
        }
        if let Ok(icon) = Icon::from_resource(1, None) {
            window_builder = window_builder.with_taskbar_icon(Some(icon));
        }
    }

    let window = window_builder
        .build(&event_loop)
        .expect("Failed to create UniOffice window");

    let protocol_fs = fs_bridge.clone();
    let protocol_pending = Arc::clone(&pending_files);
    let protocol_settings = settings_store.clone();
    let drop_fs = fs_bridge.clone();

    let mut builder = WebViewBuilder::new()
        .with_custom_protocol("unioffice".into(), move |_webview_id, request| {
            protocol::handle_protocol(
                request,
                &protocol_fs,
                &protocol_pending,
                &protocol_settings,
            )
            .map(Cow::Owned)
        })
        .with_drag_drop_handler(move |event| {
            if let DragDropEvent::Drop { paths, .. } = event {
                let allowed: Vec<String> = paths
                    .into_iter()
                    .filter(|p| p.is_file())
                    .map(|p| {
                        drop_fs.allow_path(&p);
                        p.to_string_lossy().to_string()
                    })
                    .collect();
                if !allowed.is_empty() {
                    let _ = proxy.send_event(UserEvent::OpenFiles {
                        paths: allowed,
                        focus: false,
                    });
                }
            }
            true
        });

    #[cfg(debug_assertions)]
    {
        builder = builder
            .with_devtools(true)
            .with_url("http://localhost:5173");
    }

    #[cfg(not(debug_assertions))]
    {
        builder = builder.with_url("http://unioffice.localhost/");
    }

    let webview = builder.build(&window)?;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                // Clean up instance.json before process exits
                let _ = instance_guard.take();
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(UserEvent::OpenFiles { paths, focus }) => {
                if focus {
                    window.set_minimized(false);
                    window.set_focus();
                }
                if !paths.is_empty() {
                    if let Ok(json) = serde_json::to_string(&paths) {
                        let script = format!(
                            "window.dispatchEvent(new CustomEvent('unioffice:open-files', {{ detail: {} }}));",
                            json
                        );
                        let _ = webview.evaluate_script(&script);
                    }
                }
            }
            _ => {}
        }
    });
}
