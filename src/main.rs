#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod file_assoc;
mod fs_bridge;
mod instance;
mod protocol;
mod settings;

use std::borrow::Cow;
use std::path::Path;
use std::sync::{Arc, Mutex};

use tao::dpi::{LogicalSize, PhysicalPosition};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::{Window, WindowBuilder};
use wry::{DragDropEvent, WebViewBuilder};

use crate::fs_bridge::FsBridge;
use crate::settings::{SettingsStore, WindowState, MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH};

#[derive(Debug)]
enum UserEvent {
    OpenFiles { paths: Vec<String>, focus: bool },
}

fn main() -> wry::Result<()> {
    let settings_store = SettingsStore::load();
    let fs_bridge = FsBridge::new();
    let pending_files: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));
    let dirty_titles: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(Vec::new()));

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

    let initial_window_state = WindowState::load();

    let mut window_builder = WindowBuilder::new()
        .with_title("UniOffice")
        .with_inner_size(LogicalSize::new(
            initial_window_state.width,
            initial_window_state.height,
        ))
        .with_min_inner_size(LogicalSize::new(MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT))
        .with_maximized(initial_window_state.maximized);

    if let (Some(x), Some(y)) = (initial_window_state.x, initial_window_state.y) {
        let is_visible_on_any_monitor = event_loop.available_monitors().any(|monitor| {
            let mpos = monitor.position();
            let msize = monitor.size();
            let left = mpos.x;
            let top = mpos.y;
            let right = mpos.x + msize.width as i32;
            let bottom = mpos.y + msize.height as i32;
            // Ensure title bar is reachable on this monitor
            x >= left - 200 && x <= right - 120 && y >= top - 10 && y <= bottom - 60
        });
        if is_visible_on_any_monitor {
            window_builder = window_builder.with_position(PhysicalPosition::new(x, y));
        }
    }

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
    let protocol_dirty = Arc::clone(&dirty_titles);
    let drop_fs = fs_bridge.clone();

    let mut builder = WebViewBuilder::new()
        .with_custom_protocol("unioffice".into(), move |_webview_id, request| {
            protocol::handle_protocol(
                request,
                &protocol_fs,
                &protocol_pending,
                &protocol_settings,
                &protocol_dirty,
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

    let mut tracked_window_state = initial_window_state.clone();
    let mut saved_window_state = initial_window_state;

    let capture_normal_position = |window: &Window, state: &mut WindowState| {
        if let Ok(pos) = window.outer_position() {
            if pos.x > -30000 && pos.y > -30000 {
                state.x = Some(pos.x);
                state.y = Some(pos.y);
            }
        }
    };

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event: WindowEvent::Moved(_),
                ..
            } => {
                if !window.is_minimized() && !window.is_maximized() {
                    capture_normal_position(&window, &mut tracked_window_state);
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Resized(new_size),
                ..
            } => {
                if !window.is_minimized() {
                    let is_maximized = window.is_maximized();
                    tracked_window_state.maximized = is_maximized;
                    if !is_maximized && new_size.width > 0 && new_size.height > 0 {
                        let logical: LogicalSize<f64> = new_size.to_logical(window.scale_factor());
                        tracked_window_state.width = logical.width;
                        tracked_window_state.height = logical.height;
                        capture_normal_position(&window, &mut tracked_window_state);
                        tracked_window_state = tracked_window_state.clone().sanitized();
                    }
                    if tracked_window_state.maximized != saved_window_state.maximized {
                        if tracked_window_state.save().is_ok() {
                            saved_window_state = tracked_window_state.clone();
                        }
                    }
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Focused(false),
                ..
            } => {
                if tracked_window_state != saved_window_state {
                    if tracked_window_state.save().is_ok() {
                        saved_window_state = tracked_window_state.clone();
                    }
                }
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if settings_store.get().confirm_close_dirty {
                    let unsaved: Vec<String> = dirty_titles
                        .lock()
                        .map(|g| g.clone())
                        .unwrap_or_default();
                    if !unsaved.is_empty() {
                        let desc = if unsaved.len() == 1 {
                            format!(
                                "文档「{}」有未保存的修改，确定要关闭窗口吗？",
                                unsaved[0]
                            )
                        } else {
                            let items = unsaved
                                .iter()
                                .map(|t| format!("• {}", t))
                                .collect::<Vec<_>>()
                                .join("\n");
                            format!(
                                "以下 {} 个文档有未保存的修改，确定要关闭窗口吗？\n\n{}",
                                unsaved.len(),
                                items
                            )
                        };
                        let result = rfd::MessageDialog::new()
                            .set_parent(&window)
                            .set_title("未保存的修改 - UniOffice")
                            .set_description(&desc)
                            .set_level(rfd::MessageLevel::Warning)
                            .set_buttons(rfd::MessageButtons::YesNo)
                            .show();
                        if result != rfd::MessageDialogResult::Yes {
                            return;
                        }
                    }
                }

                if !window.is_minimized() {
                    let is_maximized = window.is_maximized();
                    tracked_window_state.maximized = is_maximized;
                    if !is_maximized {
                        let size = window.inner_size();
                        if size.width > 0 && size.height > 0 {
                            let logical: LogicalSize<f64> = size.to_logical(window.scale_factor());
                            tracked_window_state.width = logical.width;
                            tracked_window_state.height = logical.height;
                        }
                        capture_normal_position(&window, &mut tracked_window_state);
                        tracked_window_state = tracked_window_state.clone().sanitized();
                    }
                }
                let _ = tracked_window_state.save();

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
