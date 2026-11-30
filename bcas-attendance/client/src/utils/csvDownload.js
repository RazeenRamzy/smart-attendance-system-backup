// build a CSV in the browser and download it
export function toCsvDownload(filename, rows, columns) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [columns.map((c) => esc(c[1])).join(','), ...rows.map((r) => columns.map((c) => esc(r[c[0]])).join(','))].join('\n');
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}
