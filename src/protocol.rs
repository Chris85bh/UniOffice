use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use http::{header, Method, Request, Response, StatusCode};
use rust_embed::RustEmbed;
use serde::Deserialize;
use url::Url;

use crate::file_assoc;
use crate::fs_bridge::FsBridge;
use crate::instance;
use crate::settings::{AppSettings, SettingsStore};

#[derive(RustEmbed)]
#[folder = "frontend/dist"]
struct FrontendAssets;

#[derive(Deserialize)]
struct SaveDialogRequest {
    #[serde(default = "default_filename")]
    default_name: String,
    ext: Option<String>,
}

#[derive(Deserialize)]
struct FolderDialogRequest {
    default_dir: Option<String>,
}

#[derive(Deserialize)]
struct AssociationsRequest {
    extensions: Vec<String>,
}

#[derive(Deserialize)]
struct OpenWindowFileRequest {
    path: Option<String>,
}

#[derive(Deserialize)]
struct DirtyStateRequest {
    #[serde(default)]
    dirty_titles: Vec<String>,
}

fn default_filename() -> String {
    "untitled".to_string()
}

fn cors_headers(builder: http::response::Builder) -> http::response::Builder {
    builder
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(
            header::ACCESS_CONTROL_ALLOW_METHODS,
            "GET, POST, PUT, OPTIONS",
        )
        .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Content-Type")
}

fn json_response(status: StatusCode, body: String) -> Response<Vec<u8>> {
    cors_headers(Response::builder())
        .status(status)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .body(body.into_bytes())
        .unwrap()
}

pub fn handle_protocol(
    request: Request<Vec<u8>>,
    fs_bridge: &FsBridge,
    pending_files: &Arc<Mutex<Vec<String>>>,
    settings_store: &SettingsStore,
    dirty_titles: &Arc<Mutex<Vec<String>>>,
) -> Response<Vec<u8>> {
    if request.method() == Method::OPTIONS {
        return cors_headers(Response::builder())
            .status(StatusCode::NO_CONTENT)
            .body(Vec::new())
            .unwrap();
    }

    let uri_str = request.uri().to_string();
    let parsed = Url::parse(&uri_str)
        .or_else(|_| Url::parse(&format!("http://unioffice.localhost{}", uri_str)));

    let url = match parsed {
        Ok(u) => u,
        Err(_) => {
            return json_response(
                StatusCode::BAD_REQUEST,
                r#"{"error":"Invalid request URL"}"#.into(),
            )
        }
    };

    let path = url.path();
    let query: HashMap<String, String> = url.query_pairs().into_owned().collect();

    // API routes
    match (request.method(), path) {
        (&Method::GET, "/api/health") => {
            return json_response(StatusCode::OK, r#"{"ok":true,"runtime":"wry-tao"}"#.into());
        }
        (&Method::GET, "/api/init") => {
            let files = if let Ok(mut guard) = pending_files.lock() {
                let drained: Vec<String> = guard.drain(..).collect();
                drained
            } else {
                Vec::new()
            };
            let body = serde_json::json!({ "files": files }).to_string();
            return json_response(StatusCode::OK, body);
        }
        (&Method::POST, "/api/dialog/open") => {
            let paths = fs_bridge.open_file_dialog();
            let body = serde_json::json!({ "paths": paths }).to_string();
            return json_response(StatusCode::OK, body);
        }
        (&Method::POST, "/api/dialog/save") => {
            let payload: SaveDialogRequest = serde_json::from_slice(request.body())
                .unwrap_or(SaveDialogRequest {
                    default_name: default_filename(),
                    ext: None,
                });
            let default_dir = settings_store.get().default_save_dir;
            let path = fs_bridge.save_file_dialog(
                &payload.default_name,
                payload.ext.as_deref(),
                if default_dir.is_empty() {
                    None
                } else {
                    Some(default_dir.as_str())
                },
            );
            let body = serde_json::json!({ "path": path }).to_string();
            return json_response(StatusCode::OK, body);
        }
        (&Method::POST, "/api/dialog/folder") => {
            let payload: FolderDialogRequest = serde_json::from_slice(request.body())
                .unwrap_or(FolderDialogRequest { default_dir: None });
            let fallback = settings_store.get().default_save_dir;
            let initial = payload
                .default_dir
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .or_else(|| {
                    if fallback.is_empty() {
                        None
                    } else {
                        Some(fallback.as_str())
                    }
                });
            let path = fs_bridge.pick_folder_dialog(initial);
            let body = serde_json::json!({ "path": path }).to_string();
            return json_response(StatusCode::OK, body);
        }
        (&Method::GET, "/api/settings") => {
            let current = settings_store.get();
            let body = serde_json::to_string(&current).unwrap_or_else(|_| "{}".into());
            return json_response(StatusCode::OK, body);
        }
        (&Method::POST, "/api/settings") => {
            match serde_json::from_slice::<AppSettings>(request.body()) {
                Ok(next) => match settings_store.update(next) {
                    Ok(saved) => {
                        let body = serde_json::to_string(&saved).unwrap_or_else(|_| "{}".into());
                        return json_response(StatusCode::OK, body);
                    }
                    Err(err) => {
                        let body = serde_json::json!({ "error": err }).to_string();
                        return json_response(StatusCode::INTERNAL_SERVER_ERROR, body);
                    }
                },
                Err(err) => {
                    let body =
                        serde_json::json!({ "error": format!("Invalid settings payload: {}", err) })
                            .to_string();
                    return json_response(StatusCode::BAD_REQUEST, body);
                }
            }
        }
        (&Method::GET, "/api/associations") => {
            let status = file_assoc::get_associations_status();
            let body = serde_json::to_string(&status).unwrap_or_else(|_| "{}".into());
            return json_response(StatusCode::OK, body);
        }
        (&Method::POST, "/api/associations") => {
            match serde_json::from_slice::<AssociationsRequest>(request.body()) {
                Ok(payload) => match file_assoc::apply_associations(&payload.extensions) {
                    Ok(status) => {
                        let body = serde_json::to_string(&status).unwrap_or_else(|_| "{}".into());
                        return json_response(StatusCode::OK, body);
                    }
                    Err(err) => {
                        let body = serde_json::json!({ "error": err }).to_string();
                        return json_response(StatusCode::INTERNAL_SERVER_ERROR, body);
                    }
                },
                Err(err) => {
                    let body = serde_json::json!({ "error": format!("Invalid payload: {}", err) })
                        .to_string();
                    return json_response(StatusCode::BAD_REQUEST, body);
                }
            }
        }
        (&Method::POST, "/api/system/default-apps") => {
            match file_assoc::open_system_default_apps() {
                Ok(_) => return json_response(StatusCode::OK, r#"{"ok":true}"#.into()),
                Err(err) => {
                    let body = serde_json::json!({ "error": err }).to_string();
                    return json_response(StatusCode::INTERNAL_SERVER_ERROR, body);
                }
            }
        }
        (&Method::POST, "/api/window/open-file") => {
            let payload: OpenWindowFileRequest = serde_json::from_slice(request.body())
                .unwrap_or(OpenWindowFileRequest { path: None });
            match instance::spawn_new_window_with_file(payload.path.as_deref()) {
                Ok(_) => return json_response(StatusCode::OK, r#"{"ok":true}"#.into()),
                Err(err) => {
                    let body = serde_json::json!({ "error": err }).to_string();
                    return json_response(StatusCode::INTERNAL_SERVER_ERROR, body);
                }
            }
        }
        (&Method::POST, "/api/window/dirty-state") => {
            let payload: DirtyStateRequest = serde_json::from_slice(request.body())
                .unwrap_or(DirtyStateRequest {
                    dirty_titles: Vec::new(),
                });
            if let Ok(mut guard) = dirty_titles.lock() {
                *guard = payload.dirty_titles;
            }
            return json_response(StatusCode::OK, r#"{"ok":true}"#.into());
        }
        (&Method::GET, "/api/file") => {
            let Some(file_path) = query.get("path") else {
                return json_response(
                    StatusCode::BAD_REQUEST,
                    r#"{"error":"Missing path parameter"}"#.into(),
                );
            };
            match fs_bridge.read_file(file_path) {
                Ok(bytes) => {
                    return cors_headers(Response::builder())
                        .status(StatusCode::OK)
                        .header(header::CONTENT_TYPE, "application/octet-stream")
                        .body(bytes)
                        .unwrap();
                }
                Err(err) => {
                    let body = serde_json::json!({ "error": err }).to_string();
                    return json_response(StatusCode::FORBIDDEN, body);
                }
            }
        }
        (&Method::POST, "/api/file") | (&Method::PUT, "/api/file") => {
            let Some(file_path) = query.get("path") else {
                return json_response(
                    StatusCode::BAD_REQUEST,
                    r#"{"error":"Missing path parameter"}"#.into(),
                );
            };
            match fs_bridge.write_file(file_path, request.body()) {
                Ok(_) => {
                    return json_response(StatusCode::OK, r#"{"ok":true}"#.into());
                }
                Err(err) => {
                    let body = serde_json::json!({ "error": err }).to_string();
                    return json_response(StatusCode::FORBIDDEN, body);
                }
            }
        }
        _ => {}
    }

    // Embedded static frontend assets
    let asset_path = path.trim_start_matches('/');
    let asset_path = if asset_path.is_empty() {
        "index.html"
    } else {
        asset_path
    };

    if let Some(content) = FrontendAssets::get(asset_path) {
        let mime = mime_guess::from_path(asset_path).first_or_octet_stream();
        return Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, mime.as_ref())
            .body(content.data.into_owned())
            .unwrap();
    }

    // SPA fallback to index.html
    if let Some(index) = FrontendAssets::get("index.html") {
        return Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
            .body(index.data.into_owned())
            .unwrap();
    }

    Response::builder()
        .status(StatusCode::NOT_FOUND)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .body(b"UniOffice frontend assets not found. Run `npm run build` in frontend/ first.".to_vec())
        .unwrap()
}
