import { calculate, dateLabel, money, timeLabel, type Shift } from "./domain";
export type ReceiptData = {
  todayTotal: number;
  accumulated: number;
  accumulatedDate: string;
  start: string;
  end: string;
  payday: string;
  shift: Shift | null;
  timeFormat: string;
  includeBackground?: boolean;
};
const FONT = "Arial, Helvetica, sans-serif";
function loadBackgroundImage() {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load the Sahod Ledger background image."));
    image.src = "/1955d7af53f652192e4713107c87e72e.jpg";
  });
}
function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 2;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1;
  ctx.fillText(text, x, y);
  ctx.restore();
}
function round(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
// Draws the payroll summary (header through pay breakdown) straight onto a canvas,
// so the PNG never depends on DOM cloning, web fonts or remote resources.
export async function drawReceipt(d: ReceiptData) {
  const W = 400,
    P = 20,
    scale = 2;
  const rows: [string, string][] = d.shift
    ? (() => {
        const c = calculate(d.shift);
        return [
          ["Date", dateLabel(d.shift.date)],
          ["Start time", timeLabel(d.shift.time_in, d.timeFormat)],
          ["Time out", timeLabel(d.shift.time_out, d.timeFormat)],
          ["Regular salary", money(d.shift.regular)],
          [
            "Overtime duration",
            `${Math.floor(c.overtimeMinutes / 60)}h ${c.overtimeMinutes % 60}m`,
          ],
          ["Overtime pay", money(c.overtime)],
        ];
      })()
    : [["Date", "No shift recorded"]];
  const total = d.shift ? calculate(d.shift).total : 0;
  const H = 370 + rows.length * 34 + 56;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image export is not supported by this browser.");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  if (d.includeBackground !== false) {
    const background = await loadBackgroundImage();
    const imageScale = Math.max(W / background.naturalWidth, H / background.naturalHeight);
    const imageWidth = background.naturalWidth * imageScale;
    const imageHeight = background.naturalHeight * imageScale;
    ctx.drawImage(
      background,
      (canvas.width - imageWidth) / 2,
      (canvas.height - imageHeight) / 2,
      imageWidth,
      imageHeight,
    );
    ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
    ctx.fillRect(0, 0, W, H);
  }
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fff";
  ctx.font = `800 26px ${FONT}`;
  drawText(ctx, "Payroll", P, 48);
  ctx.font = `700 10px ${FONT}`;
  const badge = "ACTIVE CUTOFF";
  const bw = ctx.measureText(badge).width + 34;
  round(ctx, W - P - bw, 28, bw, 26, 13);
  ctx.fillStyle = "#171717";
  ctx.fill();
  ctx.fillStyle = "#FF7300";
  ctx.beginPath();
  ctx.arc(W - P - bw + 14, 41, 3.5, 0, Math.PI * 2);
  ctx.fill();
  drawText(ctx, badge, W - P - bw + 24, 45);
  // earnings card
  const cy = 72,
    ch = 190;
  round(ctx, P, cy, W - P * 2, ch, 22);
  ctx.fillStyle = "#222222";
  ctx.fill();
  const g = ctx.createLinearGradient(P, cy, W - P, cy + ch);
  g.addColorStop(0, "#FFFFFF");
  g.addColorStop(0.5, "#FFF0D5");
  g.addColorStop(1, "#F8D5C1");
  round(ctx, P + 6, cy + 6, W - P * 2 - 12, ch - 12, 18);
  ctx.fillStyle = g;
  ctx.fill();
  const ix = P + 24;
  ctx.fillStyle = "#6b5a4a";
  ctx.font = `700 11px ${FONT}`;
  drawText(ctx, "TODAY’S EARNINGS", ix, cy + 38);
  ctx.fillStyle = "#1a1a1a";
  ctx.font = `800 34px ${FONT}`;
  drawText(ctx, money(d.todayTotal), ix, cy + 80);
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(ix, cy + 100, W - ix * 2, 1);
  ctx.fillStyle = "#6b5a4a";
  ctx.font = `700 11px ${FONT}`;
  drawText(ctx, `OVERALL ACCUMULATED · ${dateLabel(d.accumulatedDate).toUpperCase()}`, ix, cy + 128);
  ctx.fillStyle = "#B18427";
  ctx.font = `800 26px ${FONT}`;
  drawText(ctx, money(d.accumulated), ix, cy + 162);
  // cutoff line
  ctx.font = `500 13px ${FONT}`;
  ctx.fillStyle = "#bdbdbd";
  drawText(ctx, 
    `${dateLabel(d.start, { month: "short", day: "numeric" })} – ${dateLabel(d.end)}`,
    P,
    292,
  );
  const pay = `Payday ${dateLabel(d.payday, { month: "short", day: "numeric" })}`;
  ctx.textAlign = "right";
  drawText(ctx, pay, W - P, 292);
  ctx.textAlign = "left";
  // breakdown
  ctx.fillStyle = "#fff";
  ctx.font = `700 15px ${FONT}`;
  drawText(ctx, "Pay breakdown", P, 334);
  const by = 348,
    bh = rows.length * 34 + 70;
  round(ctx, P, by, W - P * 2, bh, 18);
  ctx.fillStyle = "#171717";
  ctx.fill();
  rows.forEach(([k, v], i) => {
    const y = by + 30 + i * 34;
    ctx.fillStyle = "#9a9a9a";
    ctx.font = `500 13px ${FONT}`;
    drawText(ctx, k, P + 18, y);
    ctx.fillStyle = "#fff";
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = "right";
    drawText(ctx, v, W - P - 18, y);
    ctx.textAlign = "left";
  });
  const ty = by + bh - 24;
  ctx.fillStyle = "#2a2a2a";
  ctx.fillRect(P + 18, ty - 28, W - P * 2 - 36, 1);
  ctx.fillStyle = "#fff";
  ctx.font = `700 14px ${FONT}`;
  drawText(ctx, "Daily total", P + 18, ty);
  ctx.fillStyle = "#FF7300";
  ctx.font = `800 17px ${FONT}`;
  ctx.textAlign = "right";
  drawText(ctx, money(total), W - P - 18, ty);
  return canvas;
}
export async function downloadReceipt(d: ReceiptData, filename: string) {
  const canvas = await drawReceipt(d);
  const png = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b && b.size ? resolve(b) : reject(new Error("Could not create the PNG image."))),
      "image/png",
    ),
  );
  const url = URL.createObjectURL(png);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
