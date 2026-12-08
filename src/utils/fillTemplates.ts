import JSZip from "jszip";
import * as XLSX from "xlsx";
import type { Schedule, EmployeeSchedule, GeneratedFile } from "../types";
import { countWorkDays, shiftToSymbol } from "./scheduleParser";
import { parseAttendanceRecords, parseDepartmentMap, findExceptions, fillExceptionTemplate } from "./exceptionParser";
import { getParser, getSerializer, setCellValue, setFormulaCachedValue, removeDimension } from "./ooxmlHelpers";

const SHEET_XML_PATH = "xl/worksheets/sheet1.xml";

function normalize(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function hasPartialData(emp: EmployeeSchedule, daysInMonth: number): boolean {
  return emp.days.length < daysInMonth || emp.days.some((d) => d.shift === "");
}

function findColumnIndex(rows: unknown[][], targetRow: number, keyword: string): number | null {
  const row = rows[targetRow];
  if (!row) return null;
  for (let c = 0; c < row.length; c++) {
    if (normalize(row[c]).includes(keyword)) return c;
  }
  return null;
}

function detectDaysInTemplate(rows: unknown[][]): number {
  const dayRow = rows[3];
  if (!dayRow) return 30;
  let maxDay = 0;
  for (let c = 4; c < dayRow.length; c++) {
    const val = Number(normalize(dayRow[c]));
    if (!Number.isNaN(val) && val > maxDay) maxDay = val;
  }
  return maxDay || 30;
}

async function patchWorkbook(
  templateData: Uint8Array,
  schedule: Schedule,
  mode: "attendance" | "summary"
): Promise<Uint8Array> {
  const xlsxWorkbook = XLSX.read(templateData, {
    type: "array",
    cellText: true,
    cellDates: false,
  });
  const sheetName = xlsxWorkbook.SheetNames[0];
  const xlsxSheet = xlsxWorkbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(xlsxSheet, { header: 1, raw: false }) as unknown[][];

  const zip = await JSZip.loadAsync(templateData);
  const sheetXml = await zip.file(SHEET_XML_PATH)!.async("string");
  const doc = getParser().parseFromString(sheetXml, "application/xml");

  removeDimension(doc);

  if (mode === "attendance") {
    const daysInTemplate = detectDaysInTemplate(rows);
    const workDaysCol = findColumnIndex(rows, 4, "应出勤") ?? daysInTemplate + 4;
    const actualWorkDaysCol = findColumnIndex(rows, 4, "实际出勤") ?? workDaysCol + 14;

    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const type = normalize(row?.[3]);
      const name = normalize(row?.[2]);
      if (type !== "上班" || !name) continue;

      const emp = schedule.employees[name];
      if (!emp) continue;

      for (let day = 1; day <= schedule.daysInMonth; day++) {
        const symbol = shiftToSymbol(emp.days[day - 1]?.shift ?? "");
        if (symbol) {
          const ref = XLSX.utils.encode_cell({ r, c: 3 + day });
          setCellValue(doc, ref, symbol, "text");
        }
      }

      const workDays = countWorkDays(emp);
      setCellValue(doc, XLSX.utils.encode_cell({ r, c: workDaysCol }), workDays, "number");
      setFormulaCachedValue(doc, XLSX.utils.encode_cell({ r, c: actualWorkDaysCol }), workDays);
    }
  } else {
    for (let r = 3; r < rows.length; r++) {
      const name = normalize(rows[r]?.[4]);
      if (!name || name === "合计") break;

      const emp = schedule.employees[name];
      const workDays = emp ? countWorkDays(emp) : 0;

      setCellValue(doc, XLSX.utils.encode_cell({ r, c: 6 }), workDays, "number");
      setCellValue(doc, XLSX.utils.encode_cell({ r, c: 24 }), workDays, "number");

      for (let c = 7; c <= 23; c++) {
        setCellValue(doc, XLSX.utils.encode_cell({ r, c }), 0, "number");
      }

      if (!emp) {
        setCellValue(doc, XLSX.utils.encode_cell({ r, c: 25 }), "无排班数据", "text");
      } else if (hasPartialData(emp, schedule.daysInMonth)) {
        setCellValue(doc, XLSX.utils.encode_cell({ r, c: 25 }), "部分日期无排班", "text");
      }
    }
  }

  const newSheetXml = getSerializer().serializeToString(doc);
  zip.file(SHEET_XML_PATH, newSheetXml);
  return await zip.generateAsync({ type: "uint8array" });
}

export interface BuildOptions {
  attendanceTemplate: Uint8Array;
  summaryTemplate: Uint8Array;
  exceptionTemplate?: Uint8Array;
  attendanceRecord?: Uint8Array;
}

export async function buildFilledFiles(
  schedule: Schedule,
  options: BuildOptions,
  monthLabel: string
): Promise<GeneratedFile[]> {
  const { attendanceTemplate, summaryTemplate, exceptionTemplate, attendanceRecord } = options;

  const [attendanceData, summaryData] = await Promise.all([
    patchWorkbook(attendanceTemplate, schedule, "attendance"),
    patchWorkbook(summaryTemplate, schedule, "summary"),
  ]);

  const files: GeneratedFile[] = [
    {
      fileName: `${monthLabel}考勤表-泰蓉府（已填）.xlsx`,
      data: attendanceData,
    },
    {
      fileName: `${monthLabel}考勤汇总表（泰然成都）-泰然物业（已填）.xlsx`,
      data: summaryData,
    },
  ];

  if (exceptionTemplate && attendanceRecord) {
    const attendanceRecords = parseAttendanceRecords(attendanceRecord);
    const departmentMap = parseDepartmentMap(summaryTemplate);
    const exceptions = findExceptions(schedule, attendanceRecords, departmentMap);
    const exceptionData = await fillExceptionTemplate(exceptionTemplate, exceptions);
    files.push({
      fileName: `${monthLabel}员工考勤异常登记表（已填）.xlsx`,
      data: exceptionData,
    });
  }

  return files;
}

export function readTemplateNamesXlsx(data: Uint8Array): XLSX.WorkBook {
  return XLSX.read(data, { type: "array", cellText: true, cellDates: false });
}
