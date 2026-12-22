import nodemailer, { type Transporter } from "nodemailer";
import { env, emailEnabled, emailProvider, effectiveEmailFrom, allowedOrigins } from "../config/env.js";
import { getOrCreateBrand } from "../models/BrandConfig.js";
import { buildInvoicePdf, type InvoiceOrder } from "../services/invoice.js";

type Attachment = { filename: string; content: Buffer };

const INR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const shortId = (id?: string) => (id ?? "").slice(-8).toUpperCase();
const esc = (value: unknown) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const pretty = (value?: string) =>
  (value ?? "")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
const paymentLabel = (method?: string) =>
  method === "COD" ? "Cash on Delivery" : method === "RAZORPAY" ? "Online (Razorpay)" : method ?? "-";
const safeUrl = (value?: string): string => {
  try {
    const url = new URL(String(value ?? ""));
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
};

let smtpTransport: Transporter | null = null;
function getSmtpTransport(): Transporter {
  if (!smtpTransport) {
    smtpTransport = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth: { user: env.smtpUser, pass: env.smtpPass },
    });
  }
  return smtpTransport;
}

/**
 * Send an email through the configured transport. Never throws: order flows
 * must keep working even when the mail provider is down or unconfigured.
 */
export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  attachments?: Attachment[];
}): Promise<void> {
  if (!emailEnabled) {
    const files = opts.attachments?.length ? ` (+${opts.attachments.length} attachment)` : "";
    console.log(`[email:disabled] would send to ${opts.to}: "${opts.subject}"${files}`);
    return;
  }

  try {
    if (emailProvider === "smtp") {
      await getSmtpTransport().sendMail({
        from: effectiveEmailFrom,
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        ...(opts.attachments?.length
          ? {
              attachments: opts.attachments.map((file) => ({
                filename: file.filename,
                content: file.content,
              })),
            }
          : {}),
      });
      return;
    }

    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: effectiveEmailFrom,
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
        ...(opts.attachments?.length
          ? {
              attachments: opts.attachments.map((file) => ({
                filename: file.filename,
                content: file.content.toString("base64"),
              })),
            }
          : {}),
      }),
    });
    if (!resp.ok) {
      console.error("[email] send failed:", resp.status, await resp.text().catch(() => ""));
    }
  } catch (err) {
    console.error("[email] error:", err);
  }
}

/** Admin inbox for order activity. Falls back to the live brand support email. */
async function adminRecipient(): Promise<string> {
  if (env.orderNotificationEmail) return env.orderNotificationEmail;
  const brand = await getOrCreateBrand().catch(() => null);
  return brand?.supportEmail ?? "";
}

function shell(brandName: string, title: string, body: string, footerNote = ""): string {
  return `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
    <h2 style="color:#2563eb">${esc(brandName)}</h2>
    <h3>${esc(title)}</h3>
    ${body}
    ${footerNote ? `<p style="font-size:13px;color:#475569">${footerNote}</p>` : ""}
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0"/>
    <p style="font-size:12px;color:#64748b">This is an automated message from ${esc(brandName)}.</p>
  </div>`;
}

function itemRows(order: InvoiceOrder): string {
  return order.items
    .map(
      (it) =>
        `<tr><td style="padding:4px 0">${esc(it.title)} × ${it.quantity}</td><td style="padding:4px 0;text-align:right">${INR(
          it.lineTotal
        )}</td></tr>`
    )
    .join("");
}

function trackingBlock(order: InvoiceOrder): string {
  const info = order.courierInfo;
  const url = safeUrl(info?.trackingUrl);
  if (!info?.name && !info?.trackingId) return "";
  const parts = [
    info?.name ? `Courier: <strong>${esc(info.name)}</strong>` : "",
    info?.trackingId ? `Tracking ID: <strong>${esc(info.trackingId)}</strong>` : "",
    url ? `<a href="${esc(url)}">Track shipment</a>` : "",
  ].filter(Boolean);
  return `<p>${parts.join(" · ")}</p>`;
}

/** Build the invoice PDF and wrap it as a mail attachment. */
async function invoiceAttachments(order: InvoiceOrder): Promise<Attachment[] | undefined> {
  try {
    const content = await buildInvoicePdf(order);
    return [{ filename: `invoice-${shortId(order.id)}.pdf`, content }];
  } catch (err) {
    console.error("[email] could not build invoice PDF:", err);
    return undefined;
  }
}

/** Order confirmation email to the customer, with the invoice PDF attached. */
export async function sendOrderPlacedEmail(to: string, order: InvoiceOrder): Promise<void> {
  const brand = await getOrCreateBrand().catch(() => null);
  const name = brand?.appName ?? "Ramachandra Traders";
  const attachments = await invoiceAttachments(order);
  const body = `
    <p>Hi ${esc(order.shippingAddress.fullName)}, thank you for your order!</p>
    <p><strong>Order #${shortId(order.id)}</strong></p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${itemRows(order)}
      <tr><td style="padding-top:8px;font-weight:bold">Total</td><td style="padding-top:8px;text-align:right;font-weight:bold">${INR(
        order.total
      )}</td></tr>
    </table>
    <p>Payment: ${paymentLabel(order.paymentMethod)} · ${pretty(order.paymentStatus)}</p>
    <p>We'll notify you as your order progresses.</p>`;
  await sendEmail({
    to,
    subject: `Your ${name} order #${shortId(order.id)} is confirmed`,
    html: shell(name, "Order confirmed", body, "Your invoice is attached as a PDF."),
    attachments,
  });
}

/** New-order alert to the shop owner/admin, with the same invoice PDF attached. */
export async function sendAdminOrderPlacedEmail(
  order: InvoiceOrder,
  customer: { name: string; email: string }
): Promise<void> {
  const brand = await getOrCreateBrand().catch(() => null);
  const name = brand?.appName ?? "Ramachandra Traders";
  const to = await adminRecipient();
  if (!to) {
    console.log(`[email:admin] no recipient configured for order #${shortId(order.id)}`);
    return;
  }

  const adminUrl = `${allowedOrigins[0] ?? "http://localhost:3000"}/admin`;
  const attachments = await invoiceAttachments(order);
  const count = order.items.reduce((n, item) => n + item.quantity, 0);
  const addr = order.shippingAddress;
  const addressText = [addr.line1, addr.line2, `${addr.city}, ${addr.state} - ${addr.pincode}`]
    .filter(Boolean)
    .join(", ");

  const body = `
    <p>A new order has been placed in the shop.</p>
    <p style="font-size:18px"><strong>Order #${shortId(order.id)}</strong> · ${INR(order.total)}</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:4px 0;color:#64748b">Customer</td><td style="padding:4px 0;text-align:right">${esc(
        customer.name
      )}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b">Email</td><td style="padding:4px 0;text-align:right">${esc(
        customer.email
      )}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b">Phone</td><td style="padding:4px 0;text-align:right">${esc(
        addr.phone
      )}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b">Payment</td><td style="padding:4px 0;text-align:right">${paymentLabel(
        order.paymentMethod
      )} · ${pretty(order.paymentStatus)}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b">Items</td><td style="padding:4px 0;text-align:right">${count}</td></tr>
      <tr><td style="padding:4px 0;color:#64748b;vertical-align:top">Ship to</td><td style="padding:4px 0;text-align:right">${esc(
        addressText
      )}</td></tr>
    </table>
    <h4 style="margin:18px 0 6px">Items</h4>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${itemRows(order)}
    </table>
    <p style="margin-top:18px"><a href="${esc(adminUrl)}" style="background:#2563eb;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">Open the admin dashboard</a></p>`;
  await sendEmail({
    to,
    subject: `New order #${shortId(order.id)} - ${INR(order.total)} (${order.paymentMethod ?? "COD"})`,
    html: shell(name, "New order received", body, "The order invoice is attached as a PDF."),
    attachments,
  });
}

/** Order status-change email (confirmed / shipped / delivered / cancelled / refund). */
export async function sendOrderStatusEmail(to: string, order: InvoiceOrder): Promise<void> {
  const brand = await getOrCreateBrand().catch(() => null);
  const name = brand?.appName ?? "Ramachandra Traders";
  const statusLabel = pretty(order.status);
  const attachments = await invoiceAttachments(order);
  const tracking = trackingBlock(order);
  const body = `
    <p>Hi ${esc(order.shippingAddress.fullName)},</p>
    <p>Your order <strong>#${shortId(order.id)}</strong> is now <strong>${esc(statusLabel)}</strong>.</p>
    ${tracking}
    <p>Order total: <strong>${INR(order.total)}</strong> · Payment: ${paymentLabel(
      order.paymentMethod
    )} · ${pretty(order.paymentStatus)}</p>`;
  await sendEmail({
    to,
    subject: `Order #${shortId(order.id)} update: ${statusLabel}`,
    html: shell(name, `Order ${statusLabel}`, body, "Your invoice is attached as a PDF."),
    attachments,
  });
}

/** Alert the shop when an order is cancelled (by the customer or an admin). */
export async function sendAdminOrderCancelledEmail(
  order: InvoiceOrder,
  info: { by: "customer" | "admin"; actorName?: string }
): Promise<void> {
  const brand = await getOrCreateBrand().catch(() => null);
  const name = brand?.appName ?? "Ramachandra Traders";
  const to = await adminRecipient();
  if (!to) return;

  const attachments = await invoiceAttachments(order);
  const refundNote =
    order.paymentMethod === "RAZORPAY" && order.paymentStatus === "PAID"
      ? `<p>A paid online order was cancelled — the automatic refund is processed separately.</p>`
      : order.paymentMethod === "RAZORPAY" && order.paymentStatus === "PENDING"
        ? `<p>The online payment was never completed, so no refund is needed.</p>`
        : "";
  const body = `
    <p>Order <strong>#${shortId(order.id)}</strong> was cancelled by <strong>${esc(
      info.by === "customer" ? "the customer" : "an admin"
    )}</strong>${info.actorName ? ` (${esc(info.actorName)})` : ""}.</p>
    <p>Order total: <strong>${INR(order.total)}</strong> · ${paymentLabel(
      order.paymentMethod
    )} · ${pretty(order.paymentStatus)}</p>
    <p>Customer: ${esc(order.shippingAddress.fullName)} · ${esc(order.shippingAddress.phone)}</p>
    ${refundNote}`;
  await sendEmail({
    to,
    subject: `Order #${shortId(order.id)} cancelled - ${INR(order.total)}`,
    html: shell(name, "Order cancelled", body, "The order invoice is attached as a PDF."),
    attachments,
  });
}

/** Alert the shop when a customer requests a return. */
export async function sendAdminReturnRequestedEmail(
  order: InvoiceOrder,
  info: { customerName: string; customerEmail?: string; reason: string }
): Promise<void> {
  const brand = await getOrCreateBrand().catch(() => null);
  const name = brand?.appName ?? "Ramachandra Traders";
  const to = await adminRecipient();
  if (!to) return;

  const attachments = await invoiceAttachments(order);
  const body = `
    <p>A return was requested for order <strong>#${shortId(order.id)}</strong>.</p>
    <p>Customer: ${esc(info.customerName)}${
      info.customerEmail ? ` · ${esc(info.customerEmail)}` : ""
    }</p>
    <p>Reason: <strong>${esc(info.reason)}</strong></p>
    <p>Order total: <strong>${INR(order.total)}</strong></p>`;
  await sendEmail({
    to,
    subject: `Return requested for order #${shortId(order.id)}`,
    html: shell(name, "Return requested", body, "The order invoice is attached as a PDF."),
    attachments,
  });
}

/** Alert the shop when a refund is initiated or completed. */
export async function sendAdminRefundEmail(
  order: InvoiceOrder,
  info: { amount: number; method: string; status: string; customerName: string }
): Promise<void> {
  const brand = await getOrCreateBrand().catch(() => null);
  const name = brand?.appName ?? "Ramachandra Traders";
  const to = await adminRecipient();
  if (!to) return;

  const attachments = await invoiceAttachments(order);
  const body = `
    <p>Refund <strong>${esc(info.status)}</strong> for order <strong>#${shortId(order.id)}</strong>.</p>
    <p>Amount: <strong>${INR(info.amount)}</strong> via ${esc(info.method)}</p>
    <p>Customer: ${esc(info.customerName)}</p>`;
  await sendEmail({
    to,
    subject: `Refund ${info.status.toLowerCase()} for order #${shortId(order.id)} - ${INR(info.amount)}`,
    html: shell(name, "Refund update", body, "The order invoice is attached as a PDF."),
    attachments,
  });
}
