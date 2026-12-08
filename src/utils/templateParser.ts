import * as XLSX from "xlsx";

function normalize(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

export function getAttendanceTemplateNames(data: Uint8Array): string[] {
  const workbook = XLSX.read(data, { type: "array", cellText: true, cellDates: false });
  const sheetName = workbook.SheetNames.find((n) => n.includes("考勤表")) || workbook.SheetNames[0];
  const ws = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false }) as unknown[][];

  const names: string[] = [];
  for (const row of rows) {
    const type = normalize(row?.[3]);
    const name = normalize(row?.[2]);
    if (type === "上班" && name) {
      names.push(name);
    }
  }
  return names;
}

export function getSummaryTemplateNames(data: Uint8Array): string[] {
  const workbook = XLSX.read(data, { type: "array", cellText: true, cellDates: false });
  const sheetName = workbook.SheetNames.find((n) => n.includes("汇总表")) || workbook.SheetNames[0];
  const ws = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false }) as unknown[][];

  const names: string[] = [];
  for (let i = 3; i < rows.length; i++) {
    const name = normalize(rows[i]?.[4]);
    if (!name || name === "合计") break;
    names.push(name);
  }
  return names;
}
