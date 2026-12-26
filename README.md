# UniOffice

极简、浅色主题的轻量级类 Office 工具，基于 **Rust (`wry` + `tao`，不使用 Tauri) + React / Vite / TypeScript** 构建，支持打包为 **Windows 单 EXE**。

## 支持的 7 大文档格式

| 格式 | 扩展名 | 核心能力 |
| :--- | :--- | :--- |
| **Word 文档** | `.docx` | TipTap 富文本排版（标题/加粗/斜体/下划线/对齐/列表/表格）、`mammoth` 导入、标准 `.docx` 导出 |
| **Excel 表格** | `.xlsx`, `.xls`, `.csv` | 多 Sheet 电子表格、公式栏与实时求值 (`SUM`/`AVERAGE`/`MIN`/`MAX`/`COUNT`/四则运算)、单元格样式、`.xlsx`/`.csv` 读写 |
| **PDF 文档** | `.pdf` | `PDF.js` 离线高清渲染、`pdf-lib` 页面旋转、插入空白页、删除页、文字批注、印章盖章与保存 |
| **Markdown** | `.md`, `.markdown`, `.txt` | 编辑/分屏/预览三视图、GFM 实时渲染、快捷工具栏、导出 `.md` / `.html` |
| **PPT 演示** | `.pptx` | 幻灯片缩略图管理、16:9 画布拖拽编辑、全屏放映模式、`.pptx` 导入与导出 |
| **思维导图** | `.unimind`, `.xmind`, `.json` | 交互式脑图（`Tab` 子节点 / `Enter` 同级 / 双击编辑）、强调色、`.xmind` 导入、导出 Markdown 大纲 |
| **图片编辑** | `.png`, `.jpg`, `.webp`, `.bmp`, `.svg` | 缩放查看、画笔标注、旋转、水平/垂直翻转、亮度/对比度/黑白滤镜、撤销与导出 |

## 架构概览

- **Rust 原生宿主 (`src/`)**：`tao` 负责窗口与事件循环，`wry` 封装 Windows WebView2 并注册自定义协议 `unioffice://`（映射为 `http://unioffice.localhost/`）。
  - `rust-embed` 在 release 编译时将 `frontend/dist` 直接嵌入单 EXE。
  - `/api/file` 使用原始二进制流读写本地文件（无 Base64 膨胀），并通过路径白名单确保安全性。
  - `rfd` 提供 Windows 原生打开/保存对话框；支持命令行参数打开文件与系统拖拽。
- **前端工作台 (`frontend/`)**：React 19 + Vite + Tailwind CSS + Zustand，7 大编辑器全部动态懒加载。在普通浏览器中运行时自动降级为浏览器 File API，方便直接调试。

## 本地开发

### 1. 启动前端（无需 Rust 即可在浏览器体验全部 7 大编辑器）
```powershell
cd frontend
npm install --legacy-peer-deps
npm run dev
```
访问 `http://localhost:5173`。

### 2. 启动 Rust 桌面窗口开发模式
安装 Rust（[https://rustup.rs/](https://rustup.rs/)）后，在保持前端 `npm run dev` 运行的情况下执行：
```powershell
cargo run
```

## 导出 Windows 单 EXE

安装 Rust 工具链后，在项目根目录执行：
```powershell
.\build-windows.ps1
```
产物位于 `target\release\UniOffice.exe`（绿色单文件，直接分发运行）。
