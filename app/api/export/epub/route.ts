import type { NextRequest } from 'next/server';
import { err } from '@/lib/api-response';
import { createRouteLogger } from '@/lib/logger';
import { prepareExport, downloadResponse } from '@/lib/export/export-handler';
import { buildEpub } from '@/lib/export/epub-builder';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const prepared = await prepareExport(req);
  if (!prepared.ok) return prepared.response;
  const { model, filenameBase } = prepared;
  if (!model.options.edition) return err('validation_failed', 'Missing edition', 400);
  try {
    const buffer = await buildEpub(model, model.options.edition);
    return downloadResponse(buffer, 'application/epub+zip', filenameBase + '.epub');
  } catch (error) {
    createRouteLogger({ endpoint: '/api/export/epub' }).error('EPUB export failed', error);
    return err('internal_error', 'Failed to generate EPUB', 500);
  }
}
