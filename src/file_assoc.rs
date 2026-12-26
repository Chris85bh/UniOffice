use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionAssocStatus {
    pub ext: String,
    pub associated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssociationsResponse {
    pub supported: bool,
    pub exe_path: String,
    pub items: Vec<ExtensionAssocStatus>,
}

pub const ALL_EXTENSIONS: &[(&str, &str)] = &[
    ("docx", "UniOffice Word 文档"),
    ("xlsx", "UniOffice Excel 表格"),
    ("xls", "UniOffice Excel 表格"),
    ("csv", "UniOffice CSV 表格"),
    ("pdf", "UniOffice PDF 文档"),
    ("md", "UniOffice Markdown 文档"),
    ("markdown", "UniOffice Markdown 文档"),
    ("txt", "UniOffice 文本文档"),
    ("pptx", "UniOffice PPT 演示文稿"),
    ("unimind", "UniOffice 思维导图"),
    ("xmind", "UniOffice 思维导图"),
    ("mm", "UniOffice 思维导图"),
    ("png", "UniOffice PNG 图片"),
    ("jpg", "UniOffice JPG 图片"),
    ("jpeg", "UniOffice JPEG 图片"),
    ("webp", "UniOffice WebP 图片"),
    ("bmp", "UniOffice BMP 图片"),
    ("svg", "UniOffice SVG 图片"),
];

fn description_for_ext(ext: &str) -> &'static str {
    for (e, desc) in ALL_EXTENSIONS {
        if *e == ext {
            return desc;
        }
    }
    "UniOffice 文档"
}

fn prog_id_for_ext(ext: &str) -> String {
    format!("UniOffice.{}", ext)
}

#[cfg(target_os = "windows")]
mod win {
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    use super::{description_for_ext, prog_id_for_ext, ALL_EXTENSIONS, AssociationsResponse, ExtensionAssocStatus};

    type HKEY = *mut c_void;
    type LSTATUS = i32;

    const HKEY_CURRENT_USER: HKEY = 0x8000_0001usize as HKEY;
    const KEY_READ: u32 = 0x20019;
    const KEY_WRITE: u32 = 0x20006;
    const REG_SZ: u32 = 1;
    const ERROR_SUCCESS: LSTATUS = 0;

    const SHCNE_ASSOCCHANGED: i32 = 0x0800_0000;
    const SHCNF_IDLIST: u32 = 0x0000;

    #[link(name = "advapi32")]
    extern "system" {
        fn RegCreateKeyExW(
            hKey: HKEY,
            lpSubKey: *const u16,
            Reserved: u32,
            lpClass: *const u16,
            dwOptions: u32,
            samDesired: u32,
            lpSecurityAttributes: *const c_void,
            phkResult: *mut HKEY,
            lpdwDisposition: *mut u32,
        ) -> LSTATUS;

        fn RegOpenKeyExW(
            hKey: HKEY,
            lpSubKey: *const u16,
            ulOptions: u32,
            samDesired: u32,
            phkResult: *mut HKEY,
        ) -> LSTATUS;

        fn RegSetValueExW(
            hKey: HKEY,
            lpValueName: *const u16,
            Reserved: u32,
            dwType: u32,
            lpData: *const u8,
            cbData: u32,
        ) -> LSTATUS;

        fn RegQueryValueExW(
            hKey: HKEY,
            lpValueName: *const u16,
            lpReserved: *mut u32,
            lpType: *mut u32,
            lpData: *mut u8,
            lpcbData: *mut u32,
        ) -> LSTATUS;

        fn RegDeleteValueW(hKey: HKEY, lpValueName: *const u16) -> LSTATUS;
        fn RegDeleteTreeW(hKey: HKEY, lpSubKey: *const u16) -> LSTATUS;
        fn RegCloseKey(hKey: HKEY) -> LSTATUS;
    }

    #[link(name = "shell32")]
    extern "system" {
        fn SHChangeNotify(wEventId: i32, uFlags: u32, dwItem1: *const c_void, dwItem2: *const c_void);
        fn ShellExecuteW(
            hwnd: *mut c_void,
            lpOperation: *const u16,
            lpFile: *const u16,
            lpParameters: *const u16,
            lpDirectory: *const u16,
            nShowCmd: i32,
        ) -> isize;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    fn set_reg_sz(subkey: &str, value_name: Option<&str>, data: &str) -> Result<(), String> {
        let subkey_w = to_wide(subkey);
        let mut hkey: HKEY = ptr::null_mut();
        let status = unsafe {
            RegCreateKeyExW(
                HKEY_CURRENT_USER,
                subkey_w.as_ptr(),
                0,
                ptr::null(),
                0,
                KEY_WRITE,
                ptr::null(),
                &mut hkey,
                ptr::null_mut(),
            )
        };
        if status != ERROR_SUCCESS {
            return Err(format!("无法创建注册表项 {} (code {})", subkey, status));
        }

        let name_w = value_name.map(to_wide);
        let name_ptr = name_w.as_ref().map_or(ptr::null(), |v| v.as_ptr());
        let data_w = to_wide(data);
        let byte_len = (data_w.len() * 2) as u32;

        let set_status = unsafe {
            RegSetValueExW(
                hkey,
                name_ptr,
                0,
                REG_SZ,
                data_w.as_ptr() as *const u8,
                byte_len,
            )
        };
        unsafe { RegCloseKey(hkey) };

        if set_status != ERROR_SUCCESS {
            return Err(format!("无法写入注册表值 {} (code {})", subkey, set_status));
        }
        Ok(())
    }

    fn read_reg_sz(subkey: &str, value_name: Option<&str>) -> Option<String> {
        let subkey_w = to_wide(subkey);
        let mut hkey: HKEY = ptr::null_mut();
        let status = unsafe {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey_w.as_ptr(),
                0,
                KEY_READ,
                &mut hkey,
            )
        };
        if status != ERROR_SUCCESS {
            return None;
        }

        let name_w = value_name.map(to_wide);
        let name_ptr = name_w.as_ref().map_or(ptr::null(), |v| v.as_ptr());
        let mut reg_type: u32 = 0;
        let mut byte_len: u32 = 0;

        let q1 = unsafe {
            RegQueryValueExW(
                hkey,
                name_ptr,
                ptr::null_mut(),
                &mut reg_type,
                ptr::null_mut(),
                &mut byte_len,
            )
        };
        if q1 != ERROR_SUCCESS || byte_len == 0 {
            unsafe { RegCloseKey(hkey) };
            return None;
        }

        let mut buf: Vec<u16> = vec![0; (byte_len as usize + 1) / 2];
        let q2 = unsafe {
            RegQueryValueExW(
                hkey,
                name_ptr,
                ptr::null_mut(),
                &mut reg_type,
                buf.as_mut_ptr() as *mut u8,
                &mut byte_len,
            )
        };
        unsafe { RegCloseKey(hkey) };

        if q2 != ERROR_SUCCESS {
            return None;
        }

        while buf.last() == Some(&0) {
            buf.pop();
        }
        Some(String::from_utf16_lossy(&buf))
    }

    fn delete_reg_value(subkey: &str, value_name: Option<&str>) {
        let subkey_w = to_wide(subkey);
        let mut hkey: HKEY = ptr::null_mut();
        let status = unsafe {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey_w.as_ptr(),
                0,
                KEY_WRITE,
                &mut hkey,
            )
        };
        if status != ERROR_SUCCESS {
            return;
        }
        let name_w = value_name.map(to_wide);
        let name_ptr = name_w.as_ref().map_or(ptr::null(), |v| v.as_ptr());
        unsafe {
            RegDeleteValueW(hkey, name_ptr);
            RegCloseKey(hkey);
        }
    }

    fn delete_reg_tree(subkey: &str) {
        let subkey_w = to_wide(subkey);
        unsafe {
            RegDeleteTreeW(HKEY_CURRENT_USER, subkey_w.as_ptr());
        }
    }

    fn current_exe_str() -> String {
        std::env::current_exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default()
    }

    fn is_ext_associated(ext: &str) -> bool {
        let prog_id = prog_id_for_ext(ext);
        let ext_key = format!(r"Software\Classes\.{}", ext);
        let Some(default_val) = read_reg_sz(&ext_key, None) else {
            return false;
        };
        if !default_val.eq_ignore_ascii_case(&prog_id) {
            return false;
        }
        let cmd_key = format!(r"Software\Classes\{}\shell\open\command", prog_id);
        read_reg_sz(&cmd_key, None).is_some()
    }

    pub fn get_status() -> AssociationsResponse {
        let items = ALL_EXTENSIONS
            .iter()
            .map(|(ext, _)| ExtensionAssocStatus {
                ext: (*ext).to_string(),
                associated: is_ext_associated(ext),
            })
            .collect();

        AssociationsResponse {
            supported: true,
            exe_path: current_exe_str(),
            items,
        }
    }

    pub fn apply(selected_exts: &[String]) -> Result<AssociationsResponse, String> {
        let exe = current_exe_str();
        if exe.is_empty() {
            return Err("无法确定 UniOffice 可执行文件路径".into());
        }

        let open_cmd = format!("\"{}\" \"%1\"", exe);
        let icon_val = format!("\"{}\",0", exe);

        // Register application entry under HKCU\Software\Classes\Applications\UniOffice.exe
        set_reg_sz(
            r"Software\Classes\Applications\UniOffice.exe",
            Some("FriendlyAppName"),
            "UniOffice",
        )?;
        set_reg_sz(
            r"Software\Classes\Applications\UniOffice.exe\shell\open\command",
            None,
            &open_cmd,
        )?;

        let normalized: Vec<String> = selected_exts
            .iter()
            .map(|s| s.trim().trim_start_matches('.').to_lowercase())
            .collect();

        for (ext, _) in ALL_EXTENSIONS {
            let ext_str = *ext;
            let prog_id = prog_id_for_ext(ext_str);
            let ext_key = format!(r"Software\Classes\.{}", ext_str);
            let open_with_key = format!(r"Software\Classes\.{}\OpenWithProgids", ext_str);
            let prog_key = format!(r"Software\Classes\{}", prog_id);

            if normalized.iter().any(|s| s == ext_str) {
                // Associate this extension
                set_reg_sz(&prog_key, None, description_for_ext(ext_str))?;
                set_reg_sz(&format!(r"{}\DefaultIcon", prog_key), None, &icon_val)?;
                set_reg_sz(
                    &format!(r"{}\shell\open\command", prog_key),
                    None,
                    &open_cmd,
                )?;
                set_reg_sz(&ext_key, None, &prog_id)?;
                set_reg_sz(&open_with_key, Some(&prog_id), "")?;
            } else {
                // Unassociate only if currently pointing to UniOffice
                if let Some(cur) = read_reg_sz(&ext_key, None) {
                    if cur.eq_ignore_ascii_case(&prog_id) {
                        delete_reg_value(&ext_key, None);
                    }
                }
                delete_reg_value(&open_with_key, Some(&prog_id));
                delete_reg_tree(&prog_key);
            }
        }

        // Notify Windows Explorer to refresh file associations & icons
        unsafe {
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, ptr::null(), ptr::null());
        }

        Ok(get_status())
    }

    pub fn open_system_default_apps() -> Result<(), String> {
        let op = to_wide("open");
        let target = to_wide("ms-settings:defaultapps");
        let res = unsafe {
            ShellExecuteW(
                ptr::null_mut(),
                op.as_ptr(),
                target.as_ptr(),
                ptr::null(),
                ptr::null(),
                1, // SW_SHOWNORMAL
            )
        };
        if res <= 32 {
            return Err("无法打开 Windows 默认应用设置".into());
        }
        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
mod non_win {
    use super::{ALL_EXTENSIONS, AssociationsResponse, ExtensionAssocStatus};

    pub fn get_status() -> AssociationsResponse {
        AssociationsResponse {
            supported: false,
            exe_path: String::new(),
            items: ALL_EXTENSIONS
                .iter()
                .map(|(ext, _)| ExtensionAssocStatus {
                    ext: (*ext).to_string(),
                    associated: false,
                })
                .collect(),
        }
    }

    pub fn apply(_selected_exts: &[String]) -> Result<AssociationsResponse, String> {
        Err("当前系统暂不支持自动设置文件关联".into())
    }

    pub fn open_system_default_apps() -> Result<(), String> {
        Err("仅支持在 Windows 上打开系统默认应用设置".into())
    }
}

pub fn get_associations_status() -> AssociationsResponse {
    #[cfg(target_os = "windows")]
    {
        win::get_status()
    }
    #[cfg(not(target_os = "windows"))]
    {
        non_win::get_status()
    }
}

pub fn apply_associations(selected_exts: &[String]) -> Result<AssociationsResponse, String> {
    #[cfg(target_os = "windows")]
    {
        win::apply(selected_exts)
    }
    #[cfg(not(target_os = "windows"))]
    {
        non_win::apply(selected_exts)
    }
}

pub fn open_system_default_apps() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        win::open_system_default_apps()
    }
    #[cfg(not(target_os = "windows"))]
    {
        non_win::open_system_default_apps()
    }
}
