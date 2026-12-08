<script setup lang="ts">
import { computed, ref } from "vue";
import type { Schedule, TemplateStatus, GeneratedFile } from "./types";
import { parseSchedule, shiftToSymbol } from "./utils/scheduleParser";
import { buildFilledFiles } from "./utils/fillTemplates";
import {
  getAttendanceTemplateNames,
  getSummaryTemplateNames,
} from "./utils/templateParser";
import {
  type SelectedFile,
  saveGeneratedFile,
  saveZip,
  selectExcelFile,
  showError,
  showInfo,
} from "./utils/fileHelpers";

const schedule = ref<Schedule | null>(null);
const scheduleFileName = ref("");
const attendanceFile = ref<SelectedFile | null>(null);
const summaryFile = ref<SelectedFile | null>(null);
const exceptionFile = ref<SelectedFile | null>(null);
const attendanceRecordFile = ref<SelectedFile | null>(null);
const generatedFiles = ref<GeneratedFile[]>([]);
const loading = ref(false);

const canGenerate = computed(
  () => !!schedule.value && !!attendanceFile.value && !!summaryFile.value
);

function buildStatus(
  file: SelectedFile | null,
  namesGetter: (data: Uint8Array) => string[]
): TemplateStatus | null {
  if (!file) return null;
  const names = namesGetter(file.data);
  const matched: string[] = [];
  const unmatched: string[] = [];
  for (const name of names) {
    if (schedule.value?.employees[name]) {
      matched.push(name);
    } else {
      unmatched.push(name);
    }
  }
  return {
    fileName: file.fileName,
    employeeNames: names,
    matched,
    unmatched,
  };
}

const attendanceStatus = computed(() =>
  buildStatus(attendanceFile.value, getAttendanceTemplateNames)
);
const summaryStatus = computed(() =>
  buildStatus(summaryFile.value, getSummaryTemplateNames)
);

async function importSchedule() {
  try {
    const file = await selectExcelFile("选择排班计划");
    if (!file) return;
    schedule.value = parseSchedule(file.data);
    scheduleFileName.value = file.fileName;
  } catch (err) {
    await showError(`排班计划解析失败：${err instanceof Error ? err.message : String(err)}`);
  }
}

async function importAttendance() {
  const file = await selectExcelFile("选择考勤表模板");
  if (!file) return;
  attendanceFile.value = file;
}

async function importSummary() {
  const file = await selectExcelFile("选择考勤汇总表模板");
  if (!file) return;
  summaryFile.value = file;
}

async function importException() {
  const file = await selectExcelFile("选择员工考勤异常登记表模板");
  if (!file) return;
  exceptionFile.value = file;
}

async function importAttendanceRecord() {
  const file = await selectExcelFile("选择考勤记录");
  if (!file) return;
  attendanceRecordFile.value = file;
}

async function generateFiles() {
  if (!canGenerate.value) return;
  loading.value = true;
  try {
    generatedFiles.value = await buildFilledFiles(
      schedule.value!,
      {
        attendanceTemplate: attendanceFile.value!.data,
        summaryTemplate: summaryFile.value!.data,
        exceptionTemplate: exceptionFile.value?.data,
        attendanceRecord: attendanceRecordFile.value?.data,
      },
      schedule.value!.month
    );
  } catch (err) {
    await showError(`生成失败：${err instanceof Error ? err.message : String(err)}`);
  } finally {
    loading.value = false;
  }
}

async function downloadOne(file: GeneratedFile) {
  const ok = await saveGeneratedFile(file);
  if (ok) await showInfo(`${file.fileName} 已保存`);
}

async function downloadZip() {
  if (generatedFiles.value.length === 0) return;
  const ok = await saveZip(generatedFiles.value, `${schedule.value?.month ?? "考勤"}已填文件.zip`);
  if (ok) await showInfo("ZIP 包已保存");
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 text-slate-800">
    <header class="bg-slate-900 text-white px-6 py-4 shadow">
      <h1 class="text-xl font-bold">考勤辅助工具</h1>
      <p class="text-slate-400 text-sm">根据排班计划自动填写考勤表与汇总表</p>
    </header>

    <main class="p-6 space-y-6 max-w-7xl mx-auto">
      <!-- 排班计划 -->
      <section class="bg-white rounded-xl shadow p-5">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-semibold">1. 导入排班计划</h2>
          <button
            @click="importSchedule"
            class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm transition"
          >
            选择排班计划
          </button>
        </div>
        <p v-if="scheduleFileName" class="mt-2 text-sm text-slate-600">
          已导入：{{ scheduleFileName }}
        </p>
        <p v-if="schedule" class="mt-2 text-sm text-slate-600">
          月份：{{ schedule.month }}，共 {{ Object.keys(schedule.employees).length }} 人有排班数据
        </p>

        <div v-if="schedule" class="mt-4 overflow-auto border rounded-lg">
          <table class="min-w-full text-xs">
            <thead class="bg-slate-100 sticky top-0">
              <tr>
                <th class="px-2 py-1 text-left font-medium border-b">姓名</th>
                <th
                  v-for="d in schedule.daysInMonth"
                  :key="d"
                  class="px-1 py-1 text-center font-medium border-b w-8"
                >
                  {{ d }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="emp in Object.values(schedule.employees)"
                :key="emp.name"
                class="border-b hover:bg-slate-50"
              >
                <td class="px-2 py-1 whitespace-nowrap">{{ emp.name }}</td>
                <td
                  v-for="d in schedule.daysInMonth"
                  :key="d"
                  class="px-1 py-1 text-center"
                  :title="emp.days[d - 1]?.shift || ''"
                >
                  {{ shiftToSymbol(emp.days[d - 1]?.shift || "") }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 模板导入 -->
      <section class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="bg-white rounded-xl shadow p-5">
          <div class="flex items-center justify-between">
            <h2 class="text-lg font-semibold">2. 导入考勤表模板</h2>
            <button
              @click="importAttendance"
              class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm transition"
            >
              选择模板
            </button>
          </div>
          <p v-if="attendanceFile" class="mt-2 text-sm text-slate-600">
            已导入：{{ attendanceFile.fileName }}
          </p>
          <div v-if="attendanceStatus" class="mt-3 text-sm space-y-1">
            <p>
              模板人数：{{ attendanceStatus.employeeNames.length }}，匹配
              <span class="text-green-600 font-medium">{{ attendanceStatus.matched.length }}</span>
              人，未匹配
              <span class="text-red-600 font-medium">{{ attendanceStatus.unmatched.length }}</span>
              人
            </p>
            <p v-if="attendanceStatus.unmatched.length > 0" class="text-red-600">
              未匹配：{{ attendanceStatus.unmatched.join("、") }}
            </p>
          </div>
        </div>

        <div class="bg-white rounded-xl shadow p-5">
          <div class="flex items-center justify-between">
            <h2 class="text-lg font-semibold">3. 导入考勤汇总表模板</h2>
            <button
              @click="importSummary"
              class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm transition"
            >
              选择模板
            </button>
          </div>
          <p v-if="summaryFile" class="mt-2 text-sm text-slate-600">
            已导入：{{ summaryFile.fileName }}
          </p>
          <div v-if="summaryStatus" class="mt-3 text-sm space-y-1">
            <p>
              模板人数：{{ summaryStatus.employeeNames.length }}，匹配
              <span class="text-green-600 font-medium">{{ summaryStatus.matched.length }}</span>
              人，未匹配
              <span class="text-red-600 font-medium">{{ summaryStatus.unmatched.length }}</span>
              人
            </p>
            <p v-if="summaryStatus.unmatched.length > 0" class="text-red-600">
              未匹配：{{ summaryStatus.unmatched.join("、") }}
            </p>
          </div>
        </div>

        <div class="bg-white rounded-xl shadow p-5">
          <div class="flex items-center justify-between">
            <h2 class="text-lg font-semibold">4. 导入异常登记表模板（可选）</h2>
            <button
              @click="importException"
              class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm transition"
            >
              选择模板
            </button>
          </div>
          <p v-if="exceptionFile" class="mt-2 text-sm text-slate-600">
            已导入：{{ exceptionFile.fileName }}
          </p>
          <p v-else class="mt-2 text-sm text-slate-500">
            不导入则只生成考勤表和汇总表
          </p>
        </div>

        <div class="bg-white rounded-xl shadow p-5">
          <div class="flex items-center justify-between">
            <h2 class="text-lg font-semibold">5. 导入考勤记录（可选）</h2>
            <button
              @click="importAttendanceRecord"
              class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm transition"
            >
              选择文件
            </button>
          </div>
          <p v-if="attendanceRecordFile" class="mt-2 text-sm text-slate-600">
            已导入：{{ attendanceRecordFile.fileName }}
          </p>
          <p v-else class="mt-2 text-sm text-slate-500">
            与异常登记表模板同时导入才会生成异常登记表
          </p>
        </div>
      </section>

      <!-- 生成 -->
      <section class="bg-white rounded-xl shadow p-5">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-semibold">6. 生成并下载</h2>
          <button
            @click="generateFiles"
            :disabled="!canGenerate || loading"
            class="px-5 py-2 bg-green-600 hover:bg-green-700 disabled:bg-slate-300 text-white rounded-lg text-sm transition"
          >
            {{ loading ? "生成中..." : "一键生成" }}
          </button>
        </div>

        <div v-if="generatedFiles.length > 0" class="mt-4 space-y-3">
          <div
            v-for="file in generatedFiles"
            :key="file.fileName"
            class="flex items-center justify-between border rounded-lg px-4 py-3 hover:bg-slate-50"
          >
            <span class="text-sm font-medium">{{ file.fileName }}</span>
            <button
              @click="downloadOne(file)"
              class="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm transition"
            >
              下载
            </button>
          </div>
          <button
            @click="downloadZip"
            class="px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-sm transition"
          >
            打包下载 ZIP
          </button>
        </div>
      </section>
    </main>
  </div>
</template>
