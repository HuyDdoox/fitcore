import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_SMTP_HOSTS = new Set(['smtp.gmail.com', 'smtp.resend.com']);
const DEFAULT_API_BASE = 'https://fitcore-api-oylw.onrender.com/api';

function resolveApiBase(): string {
  const raw = (process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  if (/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(raw)) {
    return DEFAULT_API_BASE;
  }
  return raw.endsWith('/api') ? raw : `${raw}/api`;
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({ ok: true, relay: 'fitcore-smtp' }, { status: 200 });
}

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const body = (await req.json().catch(() => null)) as {
      relayToken?: string;
      smtpHost?: string;
      smtpPort?: number;
      smtpUser?: string;
      smtpPass?: string;
      from?: string;
      to?: string;
      subject?: string;
      html?: string;
    } | null;

    if (
      !body ||
      !body.relayToken ||
      !body.smtpHost ||
      !body.smtpUser ||
      !body.smtpPass ||
      !body.to ||
      !body.subject ||
      !body.html
    ) {
      return NextResponse.json(
        { success: false, message: 'Missing required SMTP relay fields.' },
        { status: 400 }
      );
    }

    const host = body.smtpHost.trim().toLowerCase();
    if (!ALLOWED_SMTP_HOSTS.has(host)) {
      return NextResponse.json(
        { success: false, message: 'SMTP host is not permitted.' },
        { status: 403 }
      );
    }

    const payloadHash = crypto
      .createHash('sha256')
      .update(`${body.smtpUser}:${body.to}:${body.subject}`)
      .digest('hex');

    const verifyResp = await fetch(`${resolveApiBase()}/integrations/verify-smtp-relay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ relayToken: body.relayToken, payloadHash }),
      signal: AbortSignal.timeout(6000),
    });
    const verifyJson = (await verifyResp.json().catch(() => ({}))) as { valid?: boolean };
    if (!verifyResp.ok || !verifyJson.valid) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized SMTP relay request.' },
        { status: 401 }
      );
    }

    const usePort = host === 'smtp.gmail.com' ? 465 : Number(body.smtpPort) || 587;
    const transporter = nodemailer.createTransport({
      host,
      port: usePort,
      secure: usePort === 465,
      auth: {
        user: body.smtpUser.trim(),
        pass: body.smtpPass.replace(/\s+/g, ''),
      },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });

    await transporter.sendMail({
      from: body.from || body.smtpUser,
      to: body.to,
      subject: body.subject,
      html: body.html,
    });

    return NextResponse.json({ success: true, relayed: true }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        message: err instanceof Error ? err.message : 'SMTP relay delivery error.',
      },
      { status: 502 }
    );
  }
}
