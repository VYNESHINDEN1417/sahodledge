import { calculate, dateLabel, money, timeLabel, type Shift } from "./domain";

export type ReceiptData = {
  todayTotal: number;
  accumulated: number;
  accumulatedDate: string;
  start: string;
  end: string;
  payday: string;
  date: string;
  shifts: Shift[];
  defaultTimeIn: string;
  timeFormat: string;
  includeBackground?: boolean;
  breakdownLabel: string;
};

const FONT = "Arial, Helvetica, sans-serif";

function loadBackgroundImage() {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load the Sahod Ledger background image."));
    image.src = "/4b0fbc1e8ee57b6092b2fed9ac6ffa2e.jpg";
  });
}

function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, withShadow = false) {
  ctx.save();
  if (withShadow) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
  }
  ctx.fillText(value, x, y);
  ctx.restore();
}

function round(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panelShadow(ctx: CanvasRenderingContext2D, draw: () => void) {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 9;
  draw();
  ctx.restore();
}

// Render the current compact dashboard design directly to canvas. This avoids
// DOM-clone/font/background capture bugs while keeping the PNG aligned with the UI.
export async function drawReceipt(d: ReceiptData) {
  const W = 400;
  const P = 20;
  const scale = 2;
  const items = d.shifts;
  const calculations = items.map(calculate);
  const regularTotal = items.reduce((sum, shift) => sum + shift.regular, 0);
  const overtimeTotal = calculations.reduce((sum, item) => sum + item.overtime, 0);
  const overtimeMinutes = calculations.reduce((sum, item) => sum + item.overtimeMinutes, 0);
  const dailyTotal = calculations.reduce((sum, item) => sum + item.total, 0);
  const firstShift = items[0];
  const dateText = dateLabel(d.date, { month: "short", day: "numeric", year: "numeric" });
  const rows: [string, string][] = [
    ["Date", dateText],
    ["Start time", items.length > 1 ? "Multiple shifts" : timeLabel(firstShift?.time_in ?? d.defaultTimeIn, d.timeFormat)],
    ["Time out", items.length > 1 ? "Multiple shifts" : firstShift ? timeLabel(firstShift.time_out, d.timeFormat) : "-"],
    ["Regular salary", items.length ? money(regularTotal) : "-"],
    ["Overtime duration", items.length ? `${Math.floor(overtimeMinutes / 60)}h ${overtimeMinutes % 60}m` : "-"],
    ["Overtime earnings", items.length ? money(overtimeTotal) : "-"],
  ];

  const cardY = 55;
  const cardH = 164;
  const cutoffY = cardY + cardH + 27;
  const headingY = cutoffY + 44;
  const panelY = headingY + 14;
  const panelH = 212;
  const H = panelY + panelH + 24;

  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image export is not supported by this browser.");
  ctx.scale(scale, scale);

  ctx.fillStyle = "#05050a";
  ctx.fillRect(0, 0, W, H);
  if (d.includeBackground) {
    const background = await loadBackgroundImage();
    const imageScale = Math.max(W / background.naturalWidth, H / background.naturalHeight);
    const imageWidth = background.naturalWidth * imageScale;
    const imageHeight = background.naturalHeight * imageScale;
    ctx.drawImage(background, (W - imageWidth) / 2, (H - imageHeight) / 2, imageWidth, imageHeight);
  }

  // Current home header: no active-cutoff badge.
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = "#fff";
  ctx.font = `650 22px ${FONT}`;
  text(ctx, "Payroll", P, 34, true);

  // Earnings panel, matching the compact home-screen card.
  panelShadow(ctx, () => {
    round(ctx, P, cardY, W - P * 2, cardH, 24);
    ctx.fillStyle = "#f3e2d0";
    ctx.fill();
  });
  const gradient = ctx.createLinearGradient(P, cardY, W - P, cardY + cardH);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(0.52, "#fff0d5");
  gradient.addColorStop(1, "#f8d5c1");
  round(ctx, P + 7, cardY + 7, W - P * 2 - 14, cardH - 14, 19);
  ctx.fillStyle = gradient;
  ctx.fill();

  const ix = P + 25;
  ctx.fillStyle = "#6d5d4e";
  ctx.font = `650 9px ${FONT}`;
  text(ctx, "TODAY’S EARNINGS", ix, cardY + 30);
  ctx.fillStyle = "#32261e";
  ctx.font = `650 32px ${FONT}`;
  text(ctx, money(d.todayTotal), ix, cardY + 68);

  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(ix, cardY + 83, W - ix * 2, 1);

  ctx.fillStyle = "#b1852a";
  ctx.font = `650 9px ${FONT}`;
  text(ctx, `OVERALL ACCUMULATED · ${dateLabel(d.accumulatedDate).toUpperCase()}`, ix, cardY + 108);
  ctx.font = `650 30px ${FONT}`;
  text(ctx, money(d.accumulated), ix, cardY + 143);

  // Cutoff and payday line, as displayed below the earnings panel.
  ctx.fillStyle = "#000";
  ctx.font = `500 10px ${FONT}`;
  text(ctx, `${dateLabel(d.start, { month: "short", day: "numeric" })} – ${dateLabel(d.end)}`, P + 1, cutoffY, true);
  ctx.textAlign = "right";
  text(ctx, `Payday ${dateLabel(d.payday, { month: "short", day: "numeric" })}`, W - P, cutoffY, true);
  ctx.textAlign = "left";

  // Pay breakdown heading and dark card, matching the current dashboard.
  ctx.fillStyle = "#000";
  ctx.font = `650 15px ${FONT}`;
  text(ctx, "Pay breakdown", P, headingY, true);
  ctx.textAlign = "right";
  ctx.fillStyle = "#000";
  ctx.font = `600 9px ${FONT}`;
  text(ctx, d.breakdownLabel.toUpperCase(), W - P, headingY, true);
  ctx.textAlign = "left";

  panelShadow(ctx, () => {
    round(ctx, P, panelY, W - P * 2, panelH, 9);
    ctx.fillStyle = "#1b1b1b";
    ctx.fill();
  });

  const colLeft = P + 18;
  const colRight = W - P - 18;
  rows.forEach(([label, value], index) => {
    const row = index;
    const col = row % 2;
    const line = Math.floor(row / 2);
    const x = col === 0 ? colLeft : W / 2 + 7;
    const y = panelY + 25 + line * 43;
    ctx.fillStyle = "#929292";
    ctx.font = `500 10px ${FONT}`;
    text(ctx, label, x, y);
    ctx.fillStyle = "#f2f2f2";
    ctx.font = `600 12px ${FONT}`;
    ctx.textAlign = col === 0 ? "left" : "left";
    text(ctx, value, x, y + 17);
  });

  const totalY = panelY + panelH - 20;
  ctx.fillStyle = "#4a4a4a";
  ctx.fillRect(P + 18, totalY - 28, W - P * 2 - 36, 1);
  ctx.fillStyle = "#f2f2f2";
  ctx.font = `600 12px ${FONT}`;
  text(ctx, d.date === d.accumulatedDate ? "Today's total" : "Daily total", colLeft, totalY);
  ctx.fillStyle = "#ff7200";
  ctx.font = `800 16px ${FONT}`;
  ctx.textAlign = "right";
  text(ctx, money(dailyTotal), colRight, totalY);
  ctx.textAlign = "left";

  return canvas;
}

export async function downloadReceipt(d: ReceiptData, filename: string) {
  const canvas = await drawReceipt(d);
  const png = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob && blob.size ? resolve(blob) : reject(new Error("Could not create the PNG image."))),
      "image/png",
    ),
  );
  const url = URL.createObjectURL(png);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
