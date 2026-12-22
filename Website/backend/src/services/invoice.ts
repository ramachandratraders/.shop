import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { env } from "../config/env.js";
import { getOrCreateBrand } from "../models/BrandConfig.js";

const FONT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "fonts");

/** Minimal order shape needed to render an invoice. */
export interface InvoiceOrder {
  id?: string;
  createdAt?: Date | string;
  status?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  itemsTotal?: number;
  deliveryFee?: number;
  discount?: number;
  couponCode?: string;
  notes?: string;
  total: number;
  courierInfo?: { name?: string; trackingId?: string; trackingUrl?: string } | null;
  items: {
    title: string;
    sku?: string;
    quantity: number;
    unitPrice?: number;
    lineTotal: number;
  }[];
  shippingAddress: {
    fullName: string;
    phone: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
}

const INR = (n: number) => `\u20B9${Math.round(n).toLocaleString("en-IN")}`;
const shortId = (id?: string) => (id ?? "").slice(-8).toUpperCase();
const pretty = (value?: string) =>
  (value ?? "")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const paymentLabel = (method?: string) =>
  method === "COD" ? "Cash on Delivery" : method === "RAZORPAY" ? "Online (Razorpay)" : method ?? "-";

/**
 * Render a complete A4 tax invoice for an order and return it as a PDF buffer.
 * Uses the bundled Open Sans fonts so the rupee symbol prints correctly, and
 * falls back to the PDF standard fonts if the assets are missing.
 */
export async function buildInvoicePdf(order: InvoiceOrder): Promise<Buffer> {
  const brand = await getOrCreateBrand().catch(() => null);
  const appName = brand?.appName ?? "Ramachandra Traders";
  const tagline = brand?.tagline ?? "";
  const supportPhone = brand?.supportPhone ?? "";
  const supportEmail = brand?.supportEmail ?? "";
  const invoiceNo = shortId(order.id);
  const placed = order.createdAt ? new Date(order.createdAt) : new Date();
  const dateText = placed.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

  const doc = new PDFDocument({
    size: "A4",
    margin: 40,
    info: {
      Title: `Invoice #${invoiceNo}`,
      Author: appName,
      Subject: `Order #${invoiceNo}`,
    },
  });

  const regularFile = path.join(FONT_DIR, "NotoSans-Regular.ttf");
  const boldFile = path.join(FONT_DIR, "NotoSans-Bold.ttf");
  const customFonts = existsSync(regularFile) && existsSync(boldFile);
  if (customFonts) {
    doc.registerFont("body", regularFile);
    doc.registerFont("bold", boldFile);
  }
  const BODY = customFonts ? "body" : "Helvetica";
  const BOLD = customFonts ? "bold" : "Helvetica-Bold";

  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const LEFT = 40;
  const RIGHT = doc.page.width - 40;
  const CONTENT = RIGHT - LEFT;

  // ---- Seller header (left) and invoice meta (right) ----
  doc.font(BOLD).fontSize(18).fillColor("#0f172a").text(appName, LEFT, 44, { width: CONTENT * 0.62 });
  let leftY = 68;
  if (tagline) {
    doc.font(BODY).fontSize(9).fillColor("#64748b").text(tagline, LEFT, leftY, { width: CONTENT * 0.62 });
    leftY = doc.y + 2;
  }
  const cityLine =
    [env.storeCity, env.storeState].filter(Boolean).join(", ") +
    (env.storePincode ? ` - ${env.storePincode}` : "");
  if (cityLine.trim()) {
    doc.font(BODY).fontSize(9).fillColor("#64748b").text(cityLine, LEFT, leftY, { width: CONTENT * 0.62 });
  }

  doc.font(BOLD).fontSize(16).fillColor("#0f172a").text("TAX INVOICE", LEFT, 44, { width: CONTENT, align: "right" });
  doc.font(BODY).fontSize(10).fillColor("#334155").text(`#${invoiceNo}`, LEFT, 66, { width: CONTENT, align: "right" });
  doc.font(BODY).fontSize(9).fillColor("#64748b").text(dateText, LEFT, 81, { width: CONTENT, align: "right" });
  doc.text(`Status: ${pretty(order.status)}`, LEFT, 95, { width: CONTENT, align: "right" });

  let y = 122;
  doc.moveTo(LEFT, y).lineTo(RIGHT, y).strokeColor("#e2e8f0").lineWidth(1).stroke();
  y += 16;

  // ---- Billed to / seller columns ----
  const colW = (CONTENT - 24) / 2;
  const addr = order.shippingAddress;
  doc.font(BOLD).fontSize(8).fillColor("#94a3b8").text("BILLED TO / SHIP TO", LEFT, y, { width: colW });
  doc.font(BOLD).fontSize(10).fillColor("#0f172a").text(addr.fullName, LEFT, y + 14, { width: colW });
  doc.font(BODY).fontSize(9).fillColor("#475569").text([addr.line1, addr.line2].filter(Boolean).join(", "), LEFT, y + 29, { width: colW });
  doc.text(`${addr.city}, ${addr.state} - ${addr.pincode}`, LEFT, doc.y, { width: colW });
  doc.text(`Phone: ${addr.phone}`, LEFT, doc.y, { width: colW });

  const sellerX = LEFT + colW + 24;
  doc.font(BOLD).fontSize(8).fillColor("#94a3b8").text("SELLER", sellerX, y, { width: colW, align: "right" });
  doc.font(BOLD).fontSize(10).fillColor("#0f172a").text(appName, sellerX, y + 14, { width: colW, align: "right" });
  doc.font(BODY).fontSize(9).fillColor("#475569");
  if (supportPhone) doc.text(`Phone: ${supportPhone}`, sellerX, y + 29, { width: colW, align: "right" });
  if (supportEmail) doc.text(supportEmail, sellerX, doc.y, { width: colW, align: "right" });

  y = Math.max(doc.y, y + 62) + 18;

  // ---- Items table ----
  const COLS = [
    { x: LEFT + 8, w: 240, align: "left" as const, label: "ITEM" },
    { x: LEFT + 252, w: 40, align: "center" as const, label: "QTY" },
    { x: LEFT + 296, w: 95, align: "right" as const, label: "UNIT" },
    { x: LEFT + 395, w: 112, align: "right" as const, label: "AMOUNT" },
  ];

  const tableHeader = () => {
    doc.save().rect(LEFT, y, CONTENT, 22).fill("#f1f5f9").restore();
    doc.font(BOLD).fontSize(8).fillColor("#64748b");
    for (const col of COLS) doc.text(col.label, col.x, y + 7, { width: col.w, align: col.align });
    y += 22;
  };
  tableHeader();

  for (const item of order.items) {
    doc.font(BODY).fontSize(9);
    const titleH = doc.heightOfString(item.title, { width: COLS[0].w });
    const rowH = Math.max(24, titleH + (item.sku ? 12 : 0) + 8);
    if (y + rowH > doc.page.height - 150) {
      doc.addPage();
      y = 50;
      tableHeader();
    }

    doc.font(BOLD).fontSize(9).fillColor("#0f172a").text(item.title, COLS[0].x, y + 6, { width: COLS[0].w });
    if (item.sku) {
      doc.font(BODY).fontSize(7.5).fillColor("#94a3b8").text(`SKU: ${item.sku}`, COLS[0].x, y + 6 + titleH, { width: COLS[0].w });
    }
    const unit = item.unitPrice ?? (item.quantity ? item.lineTotal / item.quantity : item.lineTotal);
    doc.font(BODY).fontSize(9).fillColor("#334155").text(String(item.quantity), COLS[1].x, y + 6, { width: COLS[1].w, align: "center" });
    doc.text(INR(unit), COLS[2].x, y + 6, { width: COLS[2].w, align: "right" });
    doc.font(BOLD).fontSize(9).fillColor("#0f172a").text(INR(item.lineTotal), COLS[3].x, y + 6, { width: COLS[3].w, align: "right" });

    y += rowH;
    doc.moveTo(LEFT, y).lineTo(RIGHT, y).strokeColor("#f1f5f9").lineWidth(0.8).stroke();
  }

  // ---- Totals ----
  y += 14;
  if (y > doc.page.height - 200) {
    doc.addPage();
    y = 50;
  }
  const totalsX = RIGHT - 220;
  const totalsW = 220;
  const totalLine = (label: string, value: string, strong = false) => {
    doc.font(strong ? BOLD : BODY).fontSize(strong ? 11 : 9).fillColor(strong ? "#0f172a" : "#475569");
    doc.text(label, totalsX, y, { width: totalsW - 90 });
    doc.text(value, totalsX + totalsW - 90, y, { width: 90, align: "right" });
    y += strong ? 18 : 14;
  };

  totalLine("Items total", INR(order.itemsTotal ?? order.items.reduce((n, i) => n + i.lineTotal, 0)));
  totalLine("Delivery", !order.deliveryFee ? "FREE" : INR(order.deliveryFee));
  if (order.discount && order.discount > 0) {
    totalLine(`Discount${order.couponCode ? ` (${order.couponCode})` : ""}`, `- ${INR(order.discount)}`);
  }
  doc.moveTo(totalsX, y).lineTo(RIGHT, y).strokeColor("#e2e8f0").lineWidth(1).stroke();
  y += 6;
  totalLine("Grand total", INR(order.total), true);

  // ---- Payment, notes and footer ----
  y += 8;
  doc.font(BODY).fontSize(9).fillColor("#475569").text(
    `Payment: ${paymentLabel(order.paymentMethod)} - ${pretty(order.paymentStatus)}`,
    LEFT,
    y,
    { width: CONTENT }
  );
  y = doc.y + 4;
  if (order.notes) {
    doc.font(BODY).fontSize(9).fillColor("#475569").text(`Order notes: ${order.notes}`, LEFT, y, { width: CONTENT });
    y = doc.y + 4;
  }
  doc.font(BODY).fontSize(8.5).fillColor("#64748b").text(
    "Prices are inclusive of GST. This is a computer-generated invoice.",
    LEFT,
    y + 6,
    { width: CONTENT }
  );

  const footerY = doc.page.height - 84;
  doc.font(BODY).fontSize(9).fillColor("#94a3b8").text(
    `Thank you for shopping with ${appName}!`,
    LEFT,
    footerY,
    { width: CONTENT, align: "center" }
  );
  doc.fontSize(7.5).text(
    "For any help, reply to your order email or contact the shop.",
    LEFT,
    footerY + 14,
    { width: CONTENT, align: "center" }
  );

  doc.end();
  return done;
}
