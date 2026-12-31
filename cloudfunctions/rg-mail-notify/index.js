'use strict';

/**
 * CloudBase 云函数：rg-mail-notify
 * 用途：后台将 Super Haley 的「Roxy 通关许愿」与「跟爸爸说的悄悄话」发送到家长 QQ 邮箱。
 * 环境变量（在腾讯云 CloudBase 控制台「函数配置 → 环境变量」填写，绝不写进代码库）：
 *   - SMTP_HOST : 默认 smtp.qq.com
 *   - SMTP_PORT : 默认 465
 *   - SMTP_USER : 发件邮箱，默认 547815581@qq.com
 *   - SMTP_PASS : QQ 邮箱 16 位 SMTP 授权码（未填写时优雅返回 sent: false，绝不报 500）
 *   - MAIL_TO   : 收件邮箱，默认 547815581@qq.com
 */

function isHttpTrigger(event) {
  return Boolean(event && (event.httpMethod || (event.requestContext && event.requestContext.http)));
}

function parseEventBody(event) {
  if (!event) return {};
  if (typeof event.body === 'string') {
    try {
      return JSON.parse(event.body);
    } catch (_e) {
      return {};
    }
  }
  if (event.body && typeof event.body === 'object') return event.body;
  return event;
}

function formatResponse(event, statusCode, bodyObj) {
  if (!isHttpTrigger(event)) return bodyObj;
  return {
    isBase64Encoded: false,
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    },
    body: JSON.stringify(bodyObj)
  };
}

function formatBeijingTime(tsMs = Date.now()) {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(new Date(tsMs));
  } catch (_e) {
    return new Date(tsMs + 8 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
  }
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

exports.main = async (event) => {
  if (isHttpTrigger(event) && String(event.httpMethod || '').toUpperCase() === 'OPTIONS') {
    return formatResponse(event, 200, { ok: true });
  }

  const input = parseEventBody(event);
  const action = String(input.action || 'send').trim();
  const smtpHost = String(process.env.SMTP_HOST || 'smtp.qq.com').trim();
  const smtpPort = Number(process.env.SMTP_PORT || 465) || 465;
  const smtpUser = String(process.env.SMTP_USER || '547815581@qq.com').trim();
  const smtpPass = String(process.env.SMTP_PASS || '').trim();
  const mailTo = String(process.env.MAIL_TO || '547815581@qq.com').trim();

  if (action === 'ping') {
    return formatResponse(event, 200, {
      ok: true,
      action: 'ping',
      smtpConfigured: Boolean(smtpPass),
      smtpHost,
      smtpPort,
      mailTo,
      source: 'cloudbase_fn:rg-mail-notify'
    });
  }

  const content = String(input.content || '').trim().slice(0, 1500);
  if (!content) {
    return formatResponse(event, 200, { ok: false, sent: false, reason: 'empty_content' });
  }

  if (!smtpPass) {
    return formatResponse(event, 200, {
      ok: true,
      sent: false,
      reason: 'smtp_pass_not_configured',
      mailTo
    });
  }

  const kind = input.kind === 'wish' ? 'wish' : 'dad_chat';
  const stageTitle = String(input.stageTitle || '').trim().slice(0, 80);
  const questTitle = String(input.questTitle || '').trim().slice(0, 100);
  const accuracyPct =
    input.accuracyPct !== undefined && input.accuracyPct !== null && Number.isFinite(Number(input.accuracyPct))
      ? Math.round(Number(input.accuracyPct))
      : null;
  const bjTime = formatBeijingTime(Date.now());

  const subjectPrefix = kind === 'wish' ? '【Super Haley 通关许愿】' : '【Super Haley 跟爸爸说悄悄话】';
  const subjectSuffix = stageTitle ? ` · ${stageTitle}` : '';
  const subject = `${subjectPrefix}${subjectSuffix}（${bjTime.slice(5, 16)}）`;

  const metaLines = [
    `时间：${bjTime}（北京时间）`,
    stageTitle ? `所在关卡：${stageTitle}` : '',
    questTitle ? `当时题目：${questTitle}` : '',
    accuracyPct !== null ? `一次独立正确率：${accuracyPct}%` : ''
  ].filter(Boolean);

  const textBody = [
    subjectPrefix,
    '',
    '孩子原话：',
    content,
    '',
    '---',
    ...metaLines,
    '',
    '（来自 火箭女孩：大都会学院 · 家长端信箱同步备份）'
  ].join('\n');

  const accentColor = kind === 'wish' ? '#ff6f00' : '#1565c0';
  const badgeText = kind === 'wish' ? '🌟 Roxy 通关许愿池来信' : '💬 爸爸头像 · 悄悄话来信';
  const htmlBody = `
    <div style="font-family:'PingFang SC','Microsoft YaHei',sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f4f7fc;border-radius:14px;">
      <div style="background:${accentColor};color:#fff;padding:12px 18px;border-radius:10px 10px 0 0;font-size:16px;font-weight:bold;">
        ${escHtml(badgeText)}
      </div>
      <div style="background:#fff;padding:20px 18px;border-radius:0 0 10px 10px;border:1px solid #dbe4f3;border-top:none;">
        <p style="margin:0 0 8px;color:#546e7a;font-size:13px;">孩子原话：</p>
        <div style="padding:14px 16px;background:#fff8e1;border-left:4px solid ${accentColor};border-radius:6px;font-size:16px;line-height:1.65;color:#1a237e;white-space:pre-wrap;">${escHtml(content)}</div>
        <div style="margin-top:16px;padding-top:12px;border-top:1px dashed #cfd8dc;color:#455a64;font-size:13px;line-height:1.8;">
          ${metaLines.map((l) => `<div>${escHtml(l)}</div>`).join('')}
        </div>
        <p style="margin:14px 0 0;color:#90a4ae;font-size:12px;">此邮件由大都会学院自动发送，并在家长端「学情 → 心愿 &amp; 悄悄话信箱」同步存档。</p>
      </div>
    </div>
  `;

  try {
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass
      }
    });
    const info = await transporter.sendMail({
      from: `"大都会学院 · Super Haley" <${smtpUser}>`,
      to: mailTo,
      subject,
      text: textBody,
      html: htmlBody
    });
    return formatResponse(event, 200, {
      ok: true,
      sent: true,
      messageId: String((info && info.messageId) || ''),
      mailTo,
      source: 'cloudbase_fn:rg-mail-notify'
    });
  } catch (err) {
    return formatResponse(event, 200, {
      ok: false,
      sent: false,
      reason: 'smtp_send_error',
      error: String((err && err.message) || err || '邮件发送异常').slice(0, 200)
    });
  }
};
