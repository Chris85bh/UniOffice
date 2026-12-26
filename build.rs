use std::env;
use std::fs;
use std::path::PathBuf;

fn main() {
    println!("cargo:rerun-if-changed=assets/icon.ico");
    println!("cargo:rerun-if-changed=build.rs");

    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os != "windows" {
        return;
    }

    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let ico_path = manifest_dir.join("assets").join("icon.ico");
    if !ico_path.exists() {
        println!("cargo:warning=assets/icon.ico not found; skipping EXE icon embedding");
        return;
    }

    let ico_bytes = fs::read(&ico_path).expect("failed to read assets/icon.ico");
    let target_arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_else(|_| "x86_64".into());
    let coff_obj = build_icon_coff_object(&ico_bytes, &target_arch)
        .expect("failed to generate Windows icon resource object");

    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let obj_path = out_dir.join("unioffice_icon.res.o");
    fs::write(&obj_path, coff_obj).expect("failed to write icon resource object");

    println!("cargo:rustc-link-arg={}", obj_path.display());
}

struct IcoEntry<'a> {
    width: u8,
    height: u8,
    color_count: u8,
    reserved: u8,
    planes: u16,
    bit_count: u16,
    data: &'a [u8],
}

fn parse_ico(ico: &[u8]) -> Result<Vec<IcoEntry<'_>>, String> {
    if ico.len() < 6 {
        return Err("ICO file too short".into());
    }
    let reserved = u16::from_le_bytes([ico[0], ico[1]]);
    let res_type = u16::from_le_bytes([ico[2], ico[3]]);
    let count = u16::from_le_bytes([ico[4], ico[5]]) as usize;
    if reserved != 0 || res_type != 1 || count == 0 {
        return Err("Invalid ICO header".into());
    }
    if ico.len() < 6 + count * 16 {
        return Err("Truncated ICO directory".into());
    }

    let mut entries = Vec::with_capacity(count);
    for i in 0..count {
        let off = 6 + i * 16;
        let width = ico[off];
        let height = ico[off + 1];
        let color_count = ico[off + 2];
        let reserved = ico[off + 3];
        let planes = u16::from_le_bytes([ico[off + 4], ico[off + 5]]);
        let bit_count = u16::from_le_bytes([ico[off + 6], ico[off + 7]]);
        let bytes_in_res =
            u32::from_le_bytes([ico[off + 8], ico[off + 9], ico[off + 10], ico[off + 11]]) as usize;
        let image_offset = u32::from_le_bytes([
            ico[off + 12],
            ico[off + 13],
            ico[off + 14],
            ico[off + 15],
        ]) as usize;

        if image_offset + bytes_in_res > ico.len() {
            return Err(format!("ICO entry {i} out of bounds"));
        }

        entries.push(IcoEntry {
            width,
            height,
            color_count,
            reserved,
            planes: if planes == 0 { 1 } else { planes },
            bit_count: if bit_count == 0 { 32 } else { bit_count },
            data: &ico[image_offset..image_offset + bytes_in_res],
        });
    }
    Ok(entries)
}

fn push_u16(buf: &mut Vec<u8>, v: u16) {
    buf.extend_from_slice(&v.to_le_bytes());
}

fn push_u32(buf: &mut Vec<u8>, v: u32) {
    buf.extend_from_slice(&v.to_le_bytes());
}

fn push_res_dir_header(buf: &mut Vec<u8>, id_entries: u16) {
    push_u32(buf, 0); // Characteristics
    push_u32(buf, 0); // TimeDateStamp
    push_u16(buf, 0); // MajorVersion
    push_u16(buf, 0); // MinorVersion
    push_u16(buf, 0); // NumberOfNamedEntries
    push_u16(buf, id_entries); // NumberOfIdEntries
}

fn push_res_dir_entry(buf: &mut Vec<u8>, id: u32, offset_or_subdir: u32) {
    push_u32(buf, id);
    push_u32(buf, offset_or_subdir);
}

/// Compiles an `.ico` into a standalone Windows COFF object file containing a `.rsrc`
/// section with `RT_ICON` (3) and `RT_GROUP_ICON` (14, ID = 1) resources.
/// Requires no external `rc.exe` or `windres`.
fn build_icon_coff_object(ico: &[u8], target_arch: &str) -> Result<Vec<u8>, String> {
    let entries = parse_ico(ico)?;
    let n = entries.len();

    let (machine, reloc_type): (u16, u16) = match target_arch {
        "x86_64" => (0x8664, 0x0003),  // IMAGE_FILE_MACHINE_AMD64, IMAGE_REL_AMD64_ADDR32NB
        "x86" => (0x014C, 0x0007),     // IMAGE_FILE_MACHINE_I386, IMAGE_REL_I386_DIR32NB
        "aarch64" => (0xAA64, 0x0002), // IMAGE_FILE_MACHINE_ARM64, IMAGE_REL_ARM64_ADDR32NB
        other => return Err(format!("Unsupported Windows target arch: {other}")),
    };

    // Build GRPICONDIR blob (6 + 14 * n bytes)
    let mut group_blob = Vec::with_capacity(6 + 14 * n);
    push_u16(&mut group_blob, 0); // reserved
    push_u16(&mut group_blob, 1); // type = 1 (icon)
    push_u16(&mut group_blob, n as u16);
    for (i, e) in entries.iter().enumerate() {
        group_blob.push(e.width);
        group_blob.push(e.height);
        group_blob.push(e.color_count);
        group_blob.push(e.reserved);
        push_u16(&mut group_blob, e.planes);
        push_u16(&mut group_blob, e.bit_count);
        push_u32(&mut group_blob, e.data.len() as u32);
        push_u16(&mut group_blob, (i + 1) as u16); // RT_ICON resource ID
    }

    // Precompute `.rsrc` directory offsets
    const SUBDIR_FLAG: u32 = 0x8000_0000;
    const RT_ICON: u32 = 3;
    const RT_GROUP_ICON: u32 = 14;
    const LANG_EN_US: u32 = 0x0409;

    let dir_root_size = 16 + 2 * 8; // 32
    let dir_icon_offset = dir_root_size;
    let dir_icon_size = 16 + n * 8;
    let dir_group_offset = dir_icon_offset + dir_icon_size;
    let dir_group_size = 16 + 8; // 24

    let lang_dirs_base = dir_group_offset + dir_group_size;
    let lang_dir_size = 16 + 8; // 24
    let data_entries_base = lang_dirs_base + (n + 1) * lang_dir_size;
    let raw_data_base = data_entries_base + (n + 1) * 16;

    // Precompute aligned raw blob offsets inside `.rsrc`
    let mut blob_offsets = Vec::with_capacity(n + 1);
    let mut cursor = raw_data_base;
    for e in &entries {
        blob_offsets.push(cursor as u32);
        cursor += e.data.len();
        cursor = (cursor + 3) & !3;
    }
    let group_blob_offset = cursor as u32;
    blob_offsets.push(group_blob_offset);
    cursor += group_blob.len();
    cursor = (cursor + 3) & !3;

    let mut rsrc = Vec::with_capacity(cursor);
    let mut relocs: Vec<u32> = Vec::with_capacity(n + 1);

    // 1. Root directory (RT_ICON = 3, RT_GROUP_ICON = 14)
    push_res_dir_header(&mut rsrc, 2);
    push_res_dir_entry(&mut rsrc, RT_ICON, SUBDIR_FLAG | (dir_icon_offset as u32));
    push_res_dir_entry(
        &mut rsrc,
        RT_GROUP_ICON,
        SUBDIR_FLAG | (dir_group_offset as u32),
    );

    // 2. RT_ICON name/ID directory (IDs 1..=n)
    push_res_dir_header(&mut rsrc, n as u16);
    for i in 0..n {
        let lang_off = (lang_dirs_base + i * lang_dir_size) as u32;
        push_res_dir_entry(&mut rsrc, (i + 1) as u32, SUBDIR_FLAG | lang_off);
    }

    // 3. RT_GROUP_ICON name/ID directory (ID = 1)
    push_res_dir_header(&mut rsrc, 1);
    let group_lang_off = (lang_dirs_base + n * lang_dir_size) as u32;
    push_res_dir_entry(&mut rsrc, 1, SUBDIR_FLAG | group_lang_off);

    // 4. Language directories (n icons + 1 group)
    for i in 0..=n {
        push_res_dir_header(&mut rsrc, 1);
        let data_entry_off = (data_entries_base + i * 16) as u32;
        push_res_dir_entry(&mut rsrc, LANG_EN_US, data_entry_off);
    }

    // 5. IMAGE_RESOURCE_DATA_ENTRY array (each OffsetToData needs an ADDR32NB relocation)
    for i in 0..n {
        let entry_offset = rsrc.len() as u32;
        relocs.push(entry_offset);
        push_u32(&mut rsrc, blob_offsets[i]);
        push_u32(&mut rsrc, entries[i].data.len() as u32);
        push_u32(&mut rsrc, 0); // CodePage
        push_u32(&mut rsrc, 0); // Reserved
    }
    {
        let entry_offset = rsrc.len() as u32;
        relocs.push(entry_offset);
        push_u32(&mut rsrc, group_blob_offset);
        push_u32(&mut rsrc, group_blob.len() as u32);
        push_u32(&mut rsrc, 0);
        push_u32(&mut rsrc, 0);
    }

    // 6. Raw icon payloads + group payload (4-byte aligned)
    for e in &entries {
        rsrc.extend_from_slice(e.data);
        while rsrc.len() % 4 != 0 {
            rsrc.push(0);
        }
    }
    rsrc.extend_from_slice(&group_blob);
    while rsrc.len() % 4 != 0 {
        rsrc.push(0);
    }

    // Assemble COFF object file
    let raw_data_ptr: u32 = 20 + 40; // COFF header (20) + 1 section header (40)
    let relocs_ptr: u32 = raw_data_ptr + rsrc.len() as u32;
    let symtab_ptr: u32 = relocs_ptr + (relocs.len() as u32) * 10;

    let mut obj = Vec::with_capacity(symtab_ptr as usize + 18 + 4);

    // COFF File Header (20 bytes)
    push_u16(&mut obj, machine);
    push_u16(&mut obj, 1); // NumberOfSections
    push_u32(&mut obj, 0); // TimeDateStamp
    push_u32(&mut obj, symtab_ptr); // PointerToSymbolTable
    push_u32(&mut obj, 1); // NumberOfSymbols
    push_u16(&mut obj, 0); // SizeOfOptionalHeader
    push_u16(&mut obj, 0); // Characteristics

    // Section Header `.rsrc` (40 bytes)
    obj.extend_from_slice(b".rsrc\0\0\0");
    push_u32(&mut obj, 0); // VirtualSize
    push_u32(&mut obj, 0); // VirtualAddress
    push_u32(&mut obj, rsrc.len() as u32); // SizeOfRawData
    push_u32(&mut obj, raw_data_ptr); // PointerToRawData
    push_u32(&mut obj, relocs_ptr); // PointerToRelocations
    push_u32(&mut obj, 0); // PointerToLinenumbers
    push_u16(&mut obj, relocs.len() as u16); // NumberOfRelocations
    push_u16(&mut obj, 0); // NumberOfLinenumbers
    push_u32(&mut obj, 0x4000_0040); // IMAGE_SCN_CNT_INITIALIZED_DATA | IMAGE_SCN_MEM_READ

    // Section Data
    obj.extend_from_slice(&rsrc);

    // Relocations (10 bytes each)
    for va in relocs {
        push_u32(&mut obj, va); // VirtualAddress
        push_u32(&mut obj, 0); // SymbolTableIndex (`.rsrc` section symbol at index 0)
        push_u16(&mut obj, reloc_type);
    }

    // Symbol Table: single `.rsrc` static section symbol (18 bytes)
    obj.extend_from_slice(b".rsrc\0\0\0");
    push_u32(&mut obj, 0); // Value
    push_u16(&mut obj, 1); // SectionNumber (1-based)
    push_u16(&mut obj, 0); // Type
    obj.push(3); // StorageClass = IMAGE_SYM_CLASS_STATIC
    obj.push(0); // NumberOfAuxSymbols

    // Empty String Table (4 bytes)
    push_u32(&mut obj, 4);

    Ok(obj)
}
