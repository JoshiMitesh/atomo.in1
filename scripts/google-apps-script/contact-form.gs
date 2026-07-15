/**
 * Atomo contact form → Google Sheet
 *
 * Setup:
 * 1. Google Sheet → Extensions → Apps Script → paste this file → Save
 * 2. Run setupSheet once (authorize when prompted)
 * 3. Deploy → New deployment → Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Copy Web app URL into config/contact.js
 */

var SHEET_NAME = "Contact Submissions";

var HEADERS = [
  "Timestamp",
  "Full Name",
  "Company",
  "Email",
  "Phone",
  "City",
  "Country",
  "Inquiry Type",
  "Use Case / Message",
  "Source",
  "IP Address",
];

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  return sheet;
}

function setupSheet() {
  var sheet = getSheet_();
  var firstRow = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  var isEmpty = firstRow.every(function (cell) {
    return cell === "" || cell === null;
  });

  if (isEmpty) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  }

  sheet
    .getRange(1, 1, 1, HEADERS.length)
    .setFontWeight("bold")
    .setBackground("#f3f4f6")
    .setWrap(true);

  sheet.setFrozenRows(1);
  sheet.autoResizeColumns(1, HEADERS.length);
  SpreadsheetApp.flush();
}

function saveSubmission_(p) {
  setupSheet();
  var sheet = getSheet_();
  var timestamp = p.timestamp ? new Date(p.timestamp) : new Date();
  var interestLabel = p.interestLabel || p.interest || "";

  sheet.appendRow([
    timestamp,
    p.name || "",
    p.company || "",
    p.email || "",
    p.phone || "",
    p.city || "",
    p.country || "",
    interestLabel,
    p.useCase || "",
    p.source || "contact_form",
    p.ip || "",
  ]);

  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, saved: true })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    if (p.name && p.email && p.country) {
      return saveSubmission_(p);
    }
    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, message: "Atomo contact form endpoint is live." })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    var p = (e && e.parameter) || {};
    return saveSubmission_(p);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
