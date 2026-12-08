export interface ShiftDay {
  day: number;
  shift: string;
}

export interface EmployeeSchedule {
  name: string;
  days: ShiftDay[];
}

export interface Schedule {
  month: string;
  year: number;
  monthNumber: number;
  daysInMonth: number;
  employees: Record<string, EmployeeSchedule>;
  shiftDefs: Record<string, string>;
}

export interface TemplateStatus {
  fileName: string;
  employeeNames: string[];
  matched: string[];
  unmatched: string[];
}

export interface GeneratedFile {
  fileName: string;
  data: Uint8Array;
}
