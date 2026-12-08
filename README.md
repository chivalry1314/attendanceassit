# 考勤辅助工具

基于 Tauri + Vue 3 + TypeScript + TailwindCSS + JSZip 的桌面应用。

只修改单元格内容，原模板的样式、合并单元格、公式、图片、线条等全部保留。

## 功能

- 导入排班计划（`.xls`/`.xlsx`）
- 导入考勤表模板与考勤汇总表模板
- 按姓名自动匹配排班数据
- 根据模板底部填表说明自动填入：出勤 `√`、休息 `O` 等符号
- 自动计算应出勤天数、实出勤天数
- 未匹配人员红字提示
- 支持分别下载或打包成 ZIP 下载

## 开发

```bash
npm install
npm run tauri dev
```

## 构建

```bash
npm run tauri build
# 仅构建 MSI
npm run tauri build -- --bundles msi
```

构建产物：

- 可执行文件：`src-tauri/target/release/attendance-assistant.exe`
- MSI 安装包：`src-tauri/target/release/bundle/msi/AttendanceAssistant_0.1.0_x64_en-US.msi`
