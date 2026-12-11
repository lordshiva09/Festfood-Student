const XLSX = require('xlsx');

function buildScanReportRows(scanLogs) {
  return scanLogs.map((row) => {
    const dateObj = new Date(row.scanned_at);
    return {
      'Scan ID': row.id,
      'Registration ID': row.registration_code || 'N/A',
      'Student Name': row.student_name || 'Unknown / Unregistered',
      'QR Token Ref': row.qr_token_ref,
      'Scan Date': dateObj.toISOString().slice(0, 10),
      'Scan Time (UTC)': dateObj.toISOString().slice(11, 19),
      'Scanner Username': row.scanner_username || 'N/A',
      'Scanner Staff Name': row.scanner_full_name || 'N/A',
      'Food Counter': row.counter_name || 'N/A',
      'Device Info': row.device_info || 'N/A',
      'Scan Result': row.scan_result,
      'Scan Number': row.scan_number ? `${row.scan_number}/3` : '-',
      'Reason / Notes': row.reason || '',
    };
  });
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function generateCsvBuffer(scanLogs) {
  const rows = buildScanReportRows(scanLogs);
  if (rows.length === 0) {
    return Buffer.from(
      'Scan ID,Registration ID,Student Name,QR Token Ref,Scan Date,Scan Time (UTC),Scanner Username,Scanner Staff Name,Food Counter,Device Info,Scan Result,Scan Number,Reason / Notes\n',
      'utf8'
    );
  }
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8');
}

function generateXlsxBuffer(scanLogs) {
  const rows = buildScanReportRows(scanLogs);
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Food Scan History');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function buildFestAccessReportRows(accessLogs) {
  return accessLogs.map((row) => {
    const dateObj = new Date(row.accessed_at);
    return {
      'Access ID': row.id,
      'Registration ID': row.registration_code || 'N/A',
      'Student Name': row.student_name || 'Unknown / Unregistered',
      Course: row.course || 'N/A',
      College: row.college_name || 'N/A',
      'QR Token Ref': row.qr_token_ref,
      'Access Date': dateObj.toLocaleDateString('en-CA'),
      'Access Time': dateObj.toLocaleTimeString('en-GB', { hour12: false }),
      'Scanner Username': row.scanner_username || 'N/A',
      'Scanner Staff Name': row.scanner_full_name || 'N/A',
      'Gate / Counter': row.counter_name || 'N/A',
      'Device Info': row.device_info || 'N/A',
      'Access Result': row.access_result,
      Notes: row.reason || '',
    };
  });
}

function generateFestAccessCsvBuffer(accessLogs) {
  const rows = buildFestAccessReportRows(accessLogs);
  if (rows.length === 0) {
    return Buffer.from(
      'Access ID,Registration ID,Student Name,Course,College,QR Token Ref,Access Date,Access Time,Scanner Username,Scanner Staff Name,Gate / Counter,Device Info,Access Result,Notes\n',
      'utf8'
    );
  }
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
  ];
  return Buffer.from(lines.join('\r\n'), 'utf8');
}

function generateFestAccessXlsxBuffer(accessLogs) {
  const rows = buildFestAccessReportRows(accessLogs);
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Fest Access QR History');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  generateCsvBuffer,
  generateXlsxBuffer,
  generateFestAccessCsvBuffer,
  generateFestAccessXlsxBuffer,
};
