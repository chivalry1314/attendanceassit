import * as XLSX from "xlsx";

export const OOXML_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

export function getParser(): DOMParser {
  return new DOMParser();
}

export function getSerializer(): XMLSerializer {
  return new XMLSerializer();
}

export function findOrCreateRow(doc: Document, rowNum: number): Element {
  const rows = doc.getElementsByTagName("row");
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].getAttribute("r") === String(rowNum)) {
      return rows[i];
    }
  }

  const newRow = doc.createElementNS(OOXML_NS, "row");
  newRow.setAttribute("r", String(rowNum));
  const sheetData = doc.getElementsByTagName("sheetData")[0];

  let inserted = false;
  for (let i = 0; i < rows.length; i++) {
    if (Number(rows[i].getAttribute("r")) > rowNum) {
      sheetData.insertBefore(newRow, rows[i]);
      inserted = true;
      break;
    }
  }
  if (!inserted) {
    sheetData.appendChild(newRow);
  }
  return newRow;
}

export function findCell(row: Element, ref: string): Element | null {
  const cells = row.getElementsByTagName("c");
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].getAttribute("r") === ref) {
      return cells[i];
    }
  }
  return null;
}

export function insertCellSorted(row: Element, cell: Element, colLetters: string) {
  const colIndex = XLSX.utils.decode_col(colLetters);
  const cells = row.getElementsByTagName("c");
  for (let i = 0; i < cells.length; i++) {
    const otherRef = cells[i].getAttribute("r")!;
    const otherCol = XLSX.utils.decode_col(otherRef.replace(/\d+$/, ""));
    if (otherCol > colIndex) {
      row.insertBefore(cell, cells[i]);
      return;
    }
  }
  row.appendChild(cell);
}

export function setCellValue(doc: Document, ref: string, value: string | number, type: "text" | "number") {
  const rowNum = Number(ref.match(/\d+$/)![0]);
  const colLetters = ref.replace(/\d+$/, "");
  const row = findOrCreateRow(doc, rowNum);
  let cell = findCell(row, ref);

  if (!cell) {
    cell = doc.createElementNS(OOXML_NS, "c");
    cell.setAttribute("r", ref);
    insertCellSorted(row, cell, colLetters);
  } else {
    while (cell.firstChild) {
      cell.removeChild(cell.firstChild);
    }
    cell.removeAttribute("t");
  }

  if (type === "text") {
    cell.setAttribute("t", "inlineStr");
    const is = doc.createElementNS(OOXML_NS, "is");
    const t = doc.createElementNS(OOXML_NS, "t");
    t.textContent = String(value);
    is.appendChild(t);
    cell.appendChild(is);
  } else {
    cell.setAttribute("t", "n");
    const v = doc.createElementNS(OOXML_NS, "v");
    v.textContent = String(value);
    cell.appendChild(v);
  }
}

export function setFormulaCachedValue(doc: Document, ref: string, value: number) {
  const rowNum = Number(ref.match(/\d+$/)![0]);
  const colLetters = ref.replace(/\d+$/, "");
  const row = findOrCreateRow(doc, rowNum);
  let cell = findCell(row, ref);

  if (!cell) {
    cell = doc.createElementNS(OOXML_NS, "c");
    cell.setAttribute("r", ref);
    insertCellSorted(row, cell, colLetters);
    const v = doc.createElementNS(OOXML_NS, "v");
    v.textContent = String(value);
    cell.appendChild(v);
    return;
  }

  const hasFormula = cell.getElementsByTagName("f").length > 0;
  if (!hasFormula) {
    while (cell.firstChild) {
      cell.removeChild(cell.firstChild);
    }
    cell.setAttribute("t", "n");
    const v = doc.createElementNS(OOXML_NS, "v");
    v.textContent = String(value);
    cell.appendChild(v);
    return;
  }

  let vNode = cell.getElementsByTagName("v")[0];
  if (!vNode) {
    vNode = doc.createElementNS(OOXML_NS, "v");
    cell.appendChild(vNode);
  }
  vNode.textContent = String(value);
}

export function removeDimension(doc: Document) {
  const dims = doc.getElementsByTagName("dimension");
  if (dims[0] && dims[0].parentNode) {
    dims[0].parentNode.removeChild(dims[0]);
  }
}
