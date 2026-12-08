import { open, save, message } from "@tauri-apps/plugin-dialog";
import { readFile, writeFile } from "@tauri-apps/plugin-fs";
import JSZip from "jszip";
import type { GeneratedFile } from "../types";

export interface SelectedFile {
  fileName: string;
  data: Uint8Array;
}

export async function selectExcelFile(title = "选择 Excel 文件"): Promise<SelectedFile | null> {
  const selected = await open({
    title,
    multiple: false,
    directory: false,
    filters: [{ name: "Excel", extensions: ["xls", "xlsx"] }],
  });
  if (!selected) return null;

  const path = Array.isArray(selected) ? selected[0] : selected;
  const fileName = path.replace(/\\/g, "/").split("/").pop() || "file";
  const data = await readFile(path);
  return { fileName, data };
}

export async function saveGeneratedFile(file: GeneratedFile): Promise<boolean> {
  const path = await save({
    defaultPath: file.fileName,
    filters: [{ name: "Excel", extensions: ["xlsx"] }],
  });
  if (!path) return false;

  await writeFile(path, file.data);
  return true;
}

export async function saveZip(files: GeneratedFile[], defaultName: string): Promise<boolean> {
  const zip = new JSZip();
  for (const f of files) {
    zip.file(f.fileName, f.data);
  }
  const data = await zip.generateAsync({ type: "uint8array" });

  const path = await save({
    defaultPath: defaultName,
    filters: [{ name: "ZIP", extensions: ["zip"] }],
  });
  if (!path) return false;

  await writeFile(path, data);
  return true;
}

export async function showInfo(text: string) {
  await message(text, { title: "提示", kind: "info" });
}

export async function showError(text: string) {
  await message(text, { title: "错误", kind: "error" });
}
