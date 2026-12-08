import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { calculate, dateLabel, periods, sum, timeLabel, type Shift } from "./domain";
export function exportPDF(shifts: Shift[], all = false) {
  const doc = new jsPDF();
  const amt = (n: number) =>
    `PHP ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  doc.setFontSize(22);
  doc.text("PAY LEDGER", 14, 21);
  doc.setFontSize(10);
  doc.text(all ? "All payroll records" : "Current payroll", 14, 29);
  let y = 40;
  for (const p of periods(shifts)) {
    if (y > 230) {
      doc.addPage();
      y = 20;
    }
    doc.setFontSize(12);
    doc.text(`${dateLabel(p.start)} - ${dateLabel(p.end)}`, 14, y);
    doc.setFontSize(10);
    doc.text(
      `Payday: ${dateLabel(p.payday)}   |   ${p.shifts.length} shifts   |   Total: ${amt(sum(p.shifts))}`,
      14,
      y + 7,
    );
    autoTable(doc, {
      startY: y + 12,
      head: [["Date", "Time in", "Time out", "Regular", "OT hours", "OT pay", "Total"]],
      body: [...p.shifts].reverse().map((s) => {
        const c = calculate(s);
        return [
          dateLabel(s.date, { month: "short", day: "numeric" }),
          timeLabel(s.time_in),
          timeLabel(s.time_out),
          amt(s.regular),
          (c.overtimeMinutes / 60).toFixed(2),
          amt(c.overtime),
          amt(c.total),
        ];
      }),
      styles: { fontSize: 8, cellPadding: 3 },
      headStyles: { fillColor: [35, 35, 35] },
      columnStyles: {
        3: { halign: "right" },
        4: { halign: "right" },
        5: { halign: "right" },
        6: { halign: "right" },
      },
      margin: { bottom: 22 },
    });
    const final = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
    y = (final ?? y + 30) + 18;
  }
  if (all) {
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
    doc.setFontSize(12);
    doc.text(`Grand total: ${amt(sum(shifts))}`, 14, y);
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.text(`Pay Ledger | PHP | Asia/Manila`, 14, 287);
    doc.text(`Page ${i} of ${doc.getNumberOfPages()}`, 196, 287, { align: "right" });
  }
  doc.save(all ? "pay-ledger-all-payrolls.pdf" : "pay-ledger-current-payroll.pdf");
}
