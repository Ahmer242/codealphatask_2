import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

const legacyCspReportSchema = z.object({
  'csp-report': z.object({
    'document-uri': z.string().max(1000).optional(),
    'violated-directive': z.string().max(200).optional(),
    'effective-directive': z.string().max(200).optional(),
    'blocked-uri': z.string().max(1000).optional(),
    'source-file': z.string().max(1000).optional(),
    'line-number': z.number().int().nonnegative().optional(),
    'column-number': z.number().int().nonnegative().optional(),
    disposition: z.string().max(50).optional(),
  }).passthrough(),
});

const reportingApiEntrySchema = z.object({
  type: z.string().max(100).optional(),
  url: z.string().max(1000).optional(),
  body: z.object({
    documentURL: z.string().max(1000).optional(),
    effectiveDirective: z.string().max(200).optional(),
    blockedURL: z.string().max(1000).optional(),
    sourceFile: z.string().max(1000).optional(),
    lineNumber: z.number().int().nonnegative().optional(),
    disposition: z.string().max(50).optional(),
  }).passthrough().optional(),
}).passthrough();

const reportingApiBatchSchema = z.array(reportingApiEntrySchema).max(20);

const MAX_REPORT_BYTES = 16_384;

function stripQueryAndHash(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  if (rawUrl === 'inline' || rawUrl === 'eval' || rawUrl === 'self' || rawUrl.startsWith('data:')) {
    return rawUrl.slice(0, 64);
  }
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return rawUrl.slice(0, 200);
  }
}

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_REPORT_BYTES) {
    return NextResponse.json({ success: false, error: 'Report payload too large' }, { status: 413 });
  }

  let rawBody = '';
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid report body' }, { status: 400 });
  }

  if (!rawBody || rawBody.length > MAX_REPORT_BYTES) {
    return NextResponse.json({ success: false, error: 'Invalid report size' }, { status: 400 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON report' }, { status: 400 });
  }

  const legacy = legacyCspReportSchema.safeParse(parsedJson);
  if (legacy.success) {
    const report = legacy.data['csp-report'];
    console.warn(
      '[csp-report]',
      JSON.stringify({
        timestamp: new Date().toISOString(),
        disposition: report.disposition ?? 'unknown',
        directive: report['effective-directive'] || report['violated-directive'],
        blockedUri: stripQueryAndHash(report['blocked-uri']),
        documentUri: stripQueryAndHash(report['document-uri']),
        sourceFile: stripQueryAndHash(report['source-file']),
        line: report['line-number'],
      }),
    );
    return new NextResponse(null, { status: 204 });
  }

  const batch = reportingApiBatchSchema.safeParse(parsedJson);
  if (batch.success) {
    for (const entry of batch.data) {
      if (entry.type && entry.type !== 'csp-violation') continue;
      console.warn(
        '[csp-report]',
        JSON.stringify({
          timestamp: new Date().toISOString(),
          disposition: entry.body?.disposition ?? 'unknown',
          directive: entry.body?.effectiveDirective,
          blockedUri: stripQueryAndHash(entry.body?.blockedURL),
          documentUri: stripQueryAndHash(entry.body?.documentURL || entry.url),
          sourceFile: stripQueryAndHash(entry.body?.sourceFile),
          line: entry.body?.lineNumber,
        }),
      );
    }
    return new NextResponse(null, { status: 204 });
  }

  return NextResponse.json({ success: false, error: 'Unrecognized CSP report shape' }, { status: 400 });
}
