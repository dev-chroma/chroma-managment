import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import nodemailer from 'nodemailer';

export async function GET() {
  const hasResend = Boolean(process.env.RESEND_API_KEY);
  const hasBrevo = Boolean(process.env.BREVO_API_KEY);
  const smtpUser = process.env.SMTP_USER || process.env.GMAIL_USER;
  const smtpPass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASS;
  const hasSmtp = Boolean(smtpUser && smtpPass);
  const hasSupabase = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  return NextResponse.json({
    providers: {
      supabase: {
        configured: hasSupabase,
        senderEmail: 'noreply@mail.app.supabase.io',
      },
      resend: {
        configured: hasResend,
        fromEmail: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
      },
      brevo: {
        configured: hasBrevo,
        senderEmail: process.env.BREVO_SENDER_EMAIL || process.env.BREVO_FROM_EMAIL || 'admin@chromadiaries.in',
      },
      smtp: {
        configured: hasSmtp,
        host: process.env.SMTP_HOST || (process.env.GMAIL_USER ? 'smtp.gmail.com' : 'smtp.gmail.com'),
        user: smtpUser ? smtpUser.replace(/(?<=.{3}).(?=.*@)/g, '*') : null,
      },
    },
    activeCount: [hasResend, hasBrevo, hasSmtp, hasSupabase].filter(Boolean).length,
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { email, code, purpose, recipientName } = body;

    if (!email || !code) {
      return NextResponse.json(
        { error: 'Email and OTP code are required.' },
        { status: 400 }
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanCode = String(code).trim();
    const purposeText =
      purpose === 'reveal_password'
        ? 'decrypt and reveal protected account credentials'
        : purpose === 'test_email'
        ? 'verify live email dispatch and transactional delivery capabilities'
        : 'reset your account login password';

    const subject = `ChromaDiaries Security Verification Code: ${cleanCode}`;

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 40px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 25px rgba(0,0,0,0.05); border: 1px solid #e2e8f0;" cellspacing="0" cellpadding="0">
          <!-- Header Banner -->
          <tr>
            <td style="background-color: #064e3b; padding: 32px 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">
                ChromaDiaries 🌿
              </h1>
              <p style="margin: 6px 0 0; color: #a7f3d0; font-size: 13px; font-weight: 500;">
                Official Publication & Creative Community Studio
              </p>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding: 35px 30px;">
              <h2 style="margin: 0 0 12px; color: #0f172a; font-size: 18px; font-weight: 700;">
                Security Verification Code
              </h2>
              <p style="margin: 0 0 24px; color: #475569; font-size: 14px; line-height: 1.6;">
                Hello${recipientName ? ` <strong>${recipientName}</strong>` : ''},<br/>
                A security verification request was initiated for your registered ChromaDiaries account to <strong>${purposeText}</strong>.
              </p>

              <!-- OTP Code Display Card -->
              <div style="background-color: #f0fdf4; border: 2px dashed #059669; border-radius: 16px; padding: 24px 20px; text-align: center; margin: 0 0 24px;">
                <span style="display: block; font-size: 11px; text-transform: uppercase; font-weight: 700; color: #047857; letter-spacing: 1.5px; margin-bottom: 8px;">
                  Your 6-Digit One-Time Password
                </span>
                <span style="display: block; font-family: 'Courier New', Courier, monospace; font-size: 38px; font-weight: 900; letter-spacing: 8px; color: #065f46; margin: 4px 0 8px;">
                  ${cleanCode}
                </span>
                <span style="display: block; font-size: 12px; color: #047857; font-weight: 600;">
                  ⏳ Valid for 10 minutes only
                </span>
              </div>

              <p style="margin: 0 0 16px; color: #64748b; font-size: 13px; line-height: 1.5;">
                Enter this code on the ChromaDiaries portal to complete your verification. Never share this code with anyone. ChromaDiaries staff will never ask for your verification code.
              </p>

              <div style="border-top: 1px solid #e2e8f0; margin-top: 28px; padding-top: 20px;">
                <p style="margin: 0; color: #94a3b8; font-size: 12px; line-height: 1.5;">
                  If you did not request this OTP code, please ignore this email or immediately alert your workspace administrator.
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f8fafc; padding: 20px 30px; text-align: center; border-top: 1px solid #e2e8f0;">
              <p style="margin: 0; color: #94a3b8; font-size: 11px;">
                ChromaDiaries Studio • <a href="https://www.chromadiaries.in" style="color: #059669; text-decoration: none; font-weight: 600;">www.chromadiaries.in</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

    let deliveredVia = '';
    const errors: string[] = [];

    // 1. Try Resend if API key is present
    if (process.env.RESEND_API_KEY) {
      try {
        const resend = new Resend(process.env.RESEND_API_KEY);
        const fromEmail = process.env.RESEND_FROM_EMAIL || 'ChromaDiaries <onboarding@resend.dev>';
        const result = await resend.emails.send({
          from: fromEmail,
          to: [cleanEmail],
          subject,
          html: htmlContent,
        });

        if (result.error) {
          errors.push(`Resend error: ${result.error.message}`);
        } else {
          deliveredVia = 'Resend';
          return NextResponse.json({
            success: true,
            provider: 'resend',
            message: `OTP successfully sent to ${cleanEmail} via Resend.`,
          });
        }
      } catch (err: unknown) {
        errors.push(`Resend exception: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 2. Try Brevo if API key is present
    if (process.env.BREVO_API_KEY) {
      try {
        const senderEmail = process.env.BREVO_SENDER_EMAIL || process.env.BREVO_FROM_EMAIL || 'noreply@chromadiaries.in';
        const senderName = process.env.BREVO_SENDER_NAME || 'ChromaDiaries Studio';

        const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': process.env.BREVO_API_KEY,
            'Content-Type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify({
            sender: { name: senderName, email: senderEmail },
            to: [{ email: cleanEmail, name: recipientName || cleanEmail }],
            subject,
            htmlContent,
          }),
        });

        if (!brevoRes.ok) {
          const errText = await brevoRes.text();
          errors.push(`Brevo HTTP ${brevoRes.status}: ${errText}`);
        } else {
          deliveredVia = 'Brevo';
          return NextResponse.json({
            success: true,
            provider: 'brevo',
            message: `OTP successfully sent to ${cleanEmail} via Brevo.`,
          });
        }
      } catch (err: unknown) {
        errors.push(`Brevo exception: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 3. Try Nodemailer SMTP (e.g. Gmail App Password or custom SMTP)
    const smtpUser = process.env.SMTP_USER || process.env.GMAIL_USER;
    const smtpPass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASS;
    if (smtpUser && smtpPass) {
      try {
        const host = process.env.SMTP_HOST || (process.env.GMAIL_USER ? 'smtp.gmail.com' : 'smtp.gmail.com');
        const port = Number(process.env.SMTP_PORT) || 465;
        const secure = process.env.SMTP_SECURE === 'true' || port === 465;

        const transporter = nodemailer.createTransport({
          host,
          port,
          secure,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
        });

        await transporter.sendMail({
          from: `"ChromaDiaries Studio" <${smtpUser}>`,
          to: cleanEmail,
          subject,
          html: htmlContent,
        });

        deliveredVia = 'SMTP';
        return NextResponse.json({
          success: true,
          provider: 'smtp',
          message: `OTP successfully sent to ${cleanEmail} via SMTP (${host}).`,
        });
      } catch (err: unknown) {
        errors.push(`SMTP exception: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 4. Try Supabase Auth email dispatch (sends live from noreply@mail.app.supabase.io)
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://jvylhtbypldyttspkdal.supabase.co';
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_Q4fHWUSyInCkrEMbqGlQDg_7kVRD-hB';
    if (supabaseUrl && supabaseAnonKey) {
      try {
        const { createClient } = await import('@supabase/supabase-js');
        const supabase = createClient(supabaseUrl, supabaseAnonKey);

        const sbRes = await supabase.auth.signInWithOtp({ email: cleanEmail });

        if (sbRes.error) {
          errors.push(`Supabase Auth: ${sbRes.error.message}`);
        } else {
          deliveredVia = 'Supabase';
          return NextResponse.json({
            success: true,
            provider: 'supabase',
            message: `A security verification code has been dispatched to ${cleanEmail} via Supabase. Please check your inbox (sender: noreply@mail.app.supabase.io) and spam folder.`,
          });
        }
      } catch (err: unknown) {
        errors.push(`Supabase exception: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // If all providers failed or none are configured, return truthful error
    const failureReason =
      errors.length > 0
        ? errors.join(' | ')
        : 'No email delivery provider is configured. Please add an email service (Gmail SMTP, Resend, or Brevo) in .env.local to deliver real emails to inboxes.';

    console.warn(`[OTP Email Delivery Failed for ${cleanEmail}]:`, failureReason);

    return NextResponse.json(
      {
        success: false,
        error: failureReason,
        debugErrors: errors,
      },
      { status: 502 }
    );
  } catch (err: unknown) {
    console.error('Error handling send-otp-email request:', err);
    return NextResponse.json(
      { error: 'Internal error processing OTP email dispatch.' },
      { status: 500 }
    );
  }
}
