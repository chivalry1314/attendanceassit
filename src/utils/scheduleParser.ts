import * as XLSX from "xlsx";
import type { EmployeeSchedule, Schedule, ShiftDay } from "../types";

function normalize(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function parseYearMonth(text: string): { year: number; month: number } | null {
  const match = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月/);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) };
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function isRestCode(shift: string): boolean {
  const s = shift.trim();
  return s === "休息" || s === "空";
}

export function countWorkDays(emp: EmployeeSchedule): number {
  return emp.days.filter((d) => d.shift.trim() !== "" && !isRestCode(d.shift)).length;
}

export function shiftToSymbol(shift: string): string | null {
  const s = shift.trim();
  if (s === "") return null; // 无排班数据，保持空白
  if (isRestCode(s)) return "O";
  // 任何实际班次都视为出勤
  return "√";
}

export function parseSchedule(data: Uint8Array): Schedule {
  const workbook = XLSX.read(data, { type: "array", cellText: true, cellDates: false });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false }) as unknown[][];

  if (rows.length < 3) {
    throw new Error("排班计划文件内容不足");
  }

  const monthLabel = normalize(rows[0][0]) || "2026年11月";
  const parsed = parseYearMonth(monthLabel);
  const year = parsed?.year ?? 2026;
  const monthNumber = parsed?.month ?? 11;
  const daysInMonth = getDaysInMonth(year, monthNumber);

  const dayRow = rows[1];
  const employees: Record<string, EmployeeSchedule> = {};

  for (let r = 3; r < rows.length; r++) {
    const row = rows[r];
    const name = normalize(row[0]);
    if (!name) continue;

    const days: ShiftDay[] = [];
    for (let i = 1; i <= daysInMonth; i++) {
      const day = Number(normalize(dayRow[i]));
      if (Number.isNaN(day)) continue;
      const shift = normalize(row[i]);
      days.push({ day, shift });
    }

    if (days.length > 0) {
      employees[name] = { name, days };
    }
  }

  // 解析班次说明
  const shiftDefs: Record<string, string> = {};
  let inDefs = false;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const first = normalize(row[0]);
    if (first.includes("班次说明")) {
      inDefs = true;
      continue;
    }
    if (inDefs && first) {
      const desc = normalize(row[1]);
      if (desc) {
        shiftDefs[first] = desc;
      }
    }
  }

  return { month: monthLabel, year, monthNumber, daysInMonth, employees, shiftDefs };
}
