import JSZip from "jszip";
import * as XLSX from "xlsx";
import type { Schedule } from "../types";
import { getParser, getSerializer, setCellValue, removeDimension } from "./ooxmlHelpers";

export interface ShiftTime {
  start: string;
  end: string;
}

export interface AttendanceRecord {
  name: string;
  department: string;
  days: Record<number, string | null>;
}

export interface ExceptionRecord {
  date: string;
  name: string;
  checkInTime: string | null;
  reason: "迟到" | "缺卡";
  checkOutTime: string | null;
  department: string;
}

function normalize(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function extractTimeStrings(text: string | null): string[] {
  if (!text) return [];
  const matches = text.match(/\d{2}:\d{2}:\d{2}/g);
  return matches || [];
}

export function parseShiftTimes(shiftDefs: Record<string, string>): Record<string, ShiftTime> {
  const result: Record<string, ShiftTime> = {};
  for (const [shift, desc] of Object.entries(shiftDefs)) {
    const times = extractTimeStrings(desc);
    if (times.length >= 2) {
      result[shift] = { start: times[0], end: times[times.length - 1] };
    }
  }
  return result;
}

export function parseAttendanceRecords(data: Uint8Array): AttendanceRecord[] {
  const workbook = XLSX.read(data, { type: "array", cellText: true, cellDates: false });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false }) as unknown[][];

  if (rows.length < 2) return [];

  const header = rows[0];
  const dayColumns: { day: number; colIndex: number }[] = [];
  for (let c = 2; c < header.length; c++) {
    const cell = normalize(header[c]);
    const match = cell.match(/(\d{1,2})-(\d{1,2})/);
    if (match) {
      const day = Number(match[2]);
      dayColumns.push({ day, colIndex: c });
    }
  }

  const records: AttendanceRecord[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const name = normalize(row[0]);
    const department = normalize(row[1]);
    if (!name) continue;

    const days: Record<number, string | null> = {};
    for (const { day, colIndex } of dayColumns) {
      days[day] = normalize(row[colIndex]) || null;
    }

    records.push({ name, department, days });
  }

  return records;
}

export function parseDepartmentMap(data: Uint8Array): Record<string, string> {
  const workbook = XLSX.read(data, { type: "array", cellText: true, cellDates: false });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false }) as unknown[][];

  const map: Record<string, string> = {};
  for (let r = 3; r < rows.length; r++) {
    const row = rows[r];
    const name = normalize(row?.[4]);
    const department = normalize(row?.[2]);
    if (!name || name === "合计" || !department) break;
    map[name] = department;
  }
  return map;
}

function isRestShift(shift: string): boolean {
  const s = shift.trim();
  return s === "" || s === "休息" || s === "空";
}

function formatDateLabel(month: number, day: number): string {
  return `${month}月${day}日`;
}

export function findExceptions(
  schedule: Schedule,
  attendanceRecords: AttendanceRecord[],
  departmentMap: Record<string, string>
): ExceptionRecord[] {
  const month = schedule.monthNumber;
  const shiftTimes = parseShiftTimes(schedule.shiftDefs);
  const recordMap = new Map(attendanceRecords.map((r) => [r.name, r]));
  const exceptions: ExceptionRecord[] = [];

  for (const emp of Object.values(schedule.employees)) {
    const record = recordMap.get(emp.name);
    const department = departmentMap[emp.name];
    if (!record || !department) continue;

    for (const dayInfo of emp.days) {
      const shift = dayInfo.shift;
      if (isRestShift(shift)) continue;

      const times = shiftTimes[shift];
      if (!times) continue;

      const rawRecord = record.days[dayInfo.day];
      const recordTimes = extractTimeStrings(rawRecord);

      if (recordTimes.length === 0) {
        exceptions.push({
          date: formatDateLabel(month, dayInfo.day),
          name: emp.name,
          checkInTime: null,
          reason: "缺卡",
          checkOutTime: null,
          department,
        });
        continue;
      }

      const checkIn = recordTimes[0];
      const checkOut = recordTimes.length > 1 ? recordTimes[recordTimes.length - 1] : null;

      // 如果最早打卡时间已经晚于班次下班时间，说明这不是上班打卡记录，按缺卡处理
      if (checkIn > times.end) {
        exceptions.push({
          date: formatDateLabel(month, dayInfo.day),
          name: emp.name,
          checkInTime: null,
          reason: "缺卡",
          checkOutTime: null,
          department,
        });
        continue;
      }

      if (checkIn > times.start) {
        exceptions.push({
          date: formatDateLabel(month, dayInfo.day),
          name: emp.name,
          checkInTime: checkIn,
          reason: "迟到",
          checkOutTime: checkOut,
          department,
        });
      }
    }
  }

  return exceptions;
}

function resolveSheetXmlPath(workbookXml: string, relsXml: string, sheetName: string): string | null {
  const sheetMatch = workbookXml.match(new RegExp(`<sheet[^>]*name="${sheetName}"[^>]*r:id="([^"]*)"`));
  if (!sheetMatch) return null;
  const relId = sheetMatch[1];

  const relMatch = relsXml.match(new RegExp(`<Relationship[^>]*Id="${relId}"[^>]*Target="([^"]*)"`));
  if (!relMatch) return null;

  const target = relMatch[1].startsWith("/") ? relMatch[1].slice(1) : relMatch[1];
  return `xl/${target}`;
}

export async function fillExceptionTemplate(
  templateData: Uint8Array,
  exceptions: ExceptionRecord[]
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(templateData);
  const workbookXml = await zip.file("xl/workbook.xml")!.async("string");
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");

  const departmentGroups: Record<string, ExceptionRecord[]> = {};
  for (const ex of exceptions) {
    if (!departmentGroups[ex.department]) departmentGroups[ex.department] = [];
    departmentGroups[ex.department].push(ex);
  }

  for (const [department, records] of Object.entries(departmentGroups)) {
    const sheetPath = resolveSheetXmlPath(workbookXml, relsXml, department);
    if (!sheetPath) continue;

    const sheetXml = await zip.file(sheetPath)!.async("string");
    const doc = getParser().parseFromString(sheetXml, "application/xml");
    removeDimension(doc);

    const startRow = 3; // 第1行标题，第2行表头，从第3行开始填（1-indexed）
    for (let i = 0; i < records.length; i++) {
      const r = startRow + i;
      const record = records[i];
      setCellValue(doc, XLSX.utils.encode_cell({ r: r - 1, c: 0 }), record.date, "text");
      setCellValue(doc, XLSX.utils.encode_cell({ r: r - 1, c: 1 }), record.name, "text");
      setCellValue(doc, XLSX.utils.encode_cell({ r: r - 1, c: 2 }), record.checkInTime ?? "", "text");
      setCellValue(doc, XLSX.utils.encode_cell({ r: r - 1, c: 3 }), record.reason, "text");
      setCellValue(doc, XLSX.utils.encode_cell({ r: r - 1, c: 4 }), record.checkOutTime ?? "", "text");
    }

    const newSheetXml = getSerializer().serializeToString(doc);
    zip.file(sheetPath, newSheetXml);
  }

  return await zip.generateAsync({ type: "uint8array" });
}
