import "server-only";
import ExcelJS from "exceljs";
import { inflateRawSync } from "node:zlib";
import { MAX_RECIPIENTS, normalizeFestivalPhone } from "./logic";

export type ImportRow = { row: number; name: string; phone: string; error: string };
// Reject oversized expansion and ZIP64 before handing an untrusted ZIP to ExcelJS.
export function checkWorkbookZip(buffer: Buffer) {
  if (buffer.length > 2 * 1024 * 1024) throw new Error("Excel files must be smaller than 2 MB.");
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("Upload a valid .xlsx workbook.");
  const entries = buffer.readUInt16LE(end + 10);
  if (entries > 200 || entries < 1 || buffer.readUInt16LE(end + 4) !== 0) throw new Error("Workbook is too complex. Use the recipient template.");
  let offset = buffer.readUInt32LE(end + 16), expanded = 0;
  for (let n = 0; n < entries; n++) {
    if (offset + 46 > end || buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error("Invalid workbook archive.");
    const compressedSize = buffer.readUInt32LE(offset + 20), method = buffer.readUInt16LE(offset + 10), local = buffer.readUInt32LE(offset + 42);
    if (local + 30 > offset || buffer.readUInt32LE(local) !== 0x04034b50 || (buffer.readUInt16LE(offset + 8) & 1)) throw new Error("Invalid workbook archive.");
    const dataOffset = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    if (dataOffset + compressedSize > offset) throw new Error("Invalid workbook archive.");
    const compressed = buffer.subarray(dataOffset, dataOffset + compressedSize);
    if (buffer.readUInt32LE(offset + 24) > 20 * 1024 * 1024 - expanded) throw new Error("Workbook is too large when expanded. Use the recipient template.");
    // Check actual expansion too: ZIP size fields themselves are untrusted.
    try {
      if (method === 0) expanded += compressed.length;
      else if (method === 8) expanded += inflateRawSync(compressed, { maxOutputLength: Math.max(1, 20 * 1024 * 1024 - expanded) }).length;
      else throw new Error("Unsupported compression");
    } catch { throw new Error("Workbook archive is invalid or too large. Use the recipient template."); }
    if (expanded > 20 * 1024 * 1024) throw new Error("Workbook is too large when expanded. Use the recipient template.");
    offset += 46 + buffer.readUInt16LE(offset + 28) + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
  }
}
export async function recipientTemplate() {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Recipients");
  sheet.columns = [{ header: "Name", key: "name", width: 32 }, { header: "WhatsApp Number", key: "phone", width: 28, style: { numFmt: "@" } }];
  sheet.getRow(1).font = { bold: true };
  sheet.getCell("B1").note = "Use the full international number, e.g. +919876543210. Ten-digit numbers use India (+91). Import does not establish consent.";
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  return Buffer.from(await book.xlsx.writeBuffer());
}
export async function parseRecipients(buffer: Buffer): Promise<ImportRow[]> {
  checkWorkbookZip(buffer);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as unknown as Parameters<typeof book.xlsx.load>[0]);
  const sheet = book.worksheets[0];
  if (!sheet || sheet.rowCount > MAX_RECIPIENTS + 1) throw new Error(`Use the template with up to ${MAX_RECIPIENTS} rows.`);
  const headers = sheet.getRow(1).values as ExcelJS.CellValue[];
  const nameColumn = headers.findIndex(v => String(v || "").trim().toLowerCase() === "name");
  const phoneColumn = headers.findIndex(v => String(v || "").trim().toLowerCase() === "whatsapp number");
  if (nameColumn < 1 || phoneColumn < 1) throw new Error("The first row must contain Name and WhatsApp Number.");
  const rows: ImportRow[] = []; const seen = new Set<string>();
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const nameValue = row.getCell(nameColumn).value, phoneValue = row.getCell(phoneColumn).value;
    if (nameValue == null && phoneValue == null) return;
    const scalar = (value: ExcelJS.CellValue) => typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
    const name = scalar(nameValue), phoneRaw = scalar(phoneValue);
    const phone = normalizeFestivalPhone(phoneRaw);
    let error = typeof nameValue === "object" && nameValue !== null || typeof phoneValue === "object" && phoneValue !== null ? "Use plain values; formulas and linked cells are not supported." : !name || name.length > 120 ? "Name must contain 1–120 characters." : !phone ? "Invalid WhatsApp number." : seen.has(phone) ? "Duplicate number in this workbook." : "";
    if (typeof phoneValue === "number" && !Number.isSafeInteger(phoneValue)) error = "Format the WhatsApp number as Text.";
    if (!error) seen.add(phone);
    rows.push({ row: index, name: name.slice(0, 120), phone: phone || phoneRaw.slice(0, 40), error });
  });
  if (!rows.length) throw new Error("The workbook has no recipients.");
  return rows;
}
