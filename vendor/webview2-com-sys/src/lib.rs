#[allow(
    non_snake_case,
    non_upper_case_globals,
    non_camel_case_types,
    dead_code,
    clippy::all
)]
pub(crate) mod embedded_loader {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::sync::OnceLock;
    use windows::Win32::Foundation::HMODULE;
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
    use windows_core::{PCSTR, PCWSTR};

    static WEBVIEW2_LOADER_DLL: &[u8] = include_bytes!("../x64/WebView2Loader.dll");
    static MODULE: OnceLock<usize> = OnceLock::new();

    fn get_module() -> HMODULE {
        let raw = *MODULE.get_or_init(|| {
            let mut dll_path = std::env::temp_dir();
            dll_path.push("UniOffice_WebView2Loader_038.dll");

            let need_write = match std::fs::metadata(&dll_path) {
                Ok(m) => m.len() != WEBVIEW2_LOADER_DLL.len() as u64,
                Err(_) => true,
            };
            if need_write {
                let _ = std::fs::write(&dll_path, WEBVIEW2_LOADER_DLL);
            }

            let wide: Vec<u16> = OsStr::new(&dll_path)
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();

            unsafe {
                match LoadLibraryW(PCWSTR(wide.as_ptr())) {
                    Ok(h) => h.0 as usize,
                    Err(_) => 0,
                }
            }
        });
        HMODULE(raw as *mut core::ffi::c_void)
    }

    pub unsafe fn get_proc(name_nul: &'static str) -> *const core::ffi::c_void {
        let h = get_module();
        if h.0.is_null() {
            return core::ptr::null();
        }
        match GetProcAddress(h, PCSTR(name_nul.as_ptr())) {
            Some(f) => f as *const core::ffi::c_void,
            None => core::ptr::null(),
        }
    }
}

#[allow(
    non_snake_case,
    non_upper_case_globals,
    non_camel_case_types,
    dead_code,
    clippy::all
)]
pub mod Microsoft {
    pub mod Web {
        pub mod WebView2 {
            pub mod Win32 {
                mod windows_link {
                    macro_rules! link_webview2 {
                        ($library:literal $abi:literal fn $name:ident ($($arg:ident : $ty:ty),* $(,)?) -> $ret:ty) => {
                            #[allow(non_snake_case)]
                            unsafe fn $name($($arg: $ty),*) -> $ret {
                                type FnType = unsafe extern $abi fn($($ty),*) -> $ret;
                                let addr = crate::embedded_loader::get_proc(concat!(stringify!($name), "\0"));
                                if addr.is_null() {
                                    return windows_core::HRESULT(-2147467259i32);
                                }
                                let f: FnType = core::mem::transmute(addr);
                                f($($arg),*)
                            }
                        };
                    }

                    pub(crate) use link_webview2 as link;
                }

                include!("bindings.rs");
            }
        }
    }
}

pub mod declared_interfaces;
