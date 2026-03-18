/**
 * Verify Image Provider API
 *
 * Lightweight endpoint that validates provider credentials without generating images.
 *
 * POST /api/verify-image-provider
 *
 * Headers:
 *   x-image-provider: ImageProviderId
 *   x-image-model: string (optional)
 *   x-api-key: string (optional, server fallback)
 *   x-base-url: string (optional, server fallback)
 *
 * Response: { success: boolean, message: string }
 */

import { NextRequest } from 'next/server';
import { testImageConnectivity } from '@/lib/media/image-providers';
import { resolveImageApiKey, resolveImageBaseUrl } from '@/lib/server/provider-config';
import type { ImageProviderId } from '@/lib/media/types';
import { apiError, apiSuccess } from '@/lib/server/api-response';
import { createLogger } from '@/lib/logger';
import { validateUrlForSSRF } from '@/lib/server/ssrf-guard';

const log = createLogger('VerifyImageProvider');
const DEFAULT_BASE_URL = 'http://127.0.0.1:7886';

export async function POST(request: NextRequest) {
  try {
    const providerId = (request.headers.get('x-image-provider') || 'seedream') as ImageProviderId;
    const model = request.headers.get('x-image-model') || undefined;
    const clientApiKey = request.headers.get('x-api-key') || undefined;
    const clientBaseUrl = request.headers.get('x-base-url') || undefined;

    log.info('Verify image provider request:', {
      providerId,
      model,
      hasApiKey: !!clientApiKey,
      baseUrl: clientBaseUrl,
    });

    if (clientBaseUrl && process.env.NODE_ENV === 'production') {
      const ssrfError = validateUrlForSSRF(clientBaseUrl);
      if (ssrfError) {
        log.error('SSRF validation failed:', ssrfError);
        return apiError('INVALID_URL', 403, ssrfError);
      }
    }

    // For draw-things (local provider), skip API key requirement
    if (providerId === 'draw-things') {
      const baseUrl = clientBaseUrl?.trim() || DEFAULT_BASE_URL;
      
      log.info('Testing Draw Things connectivity:', { baseUrl });
      
      if (baseUrl && process.env.NODE_ENV === 'production') {
        const ssrfError = validateUrlForSSRF(baseUrl);
        if (ssrfError) {
          return apiError('INVALID_URL', 403, ssrfError);
        }
      }
      
      const result = await testImageConnectivity({
        providerId,
        apiKey: '', // Not required for draw-things
        baseUrl,
        model,
      });
      
      log.info('Draw Things connectivity test result:', result);
      
      if (!result.success) {
        return apiError('UPSTREAM_ERROR', 500, result.message);
      }
      
      return apiSuccess({ message: result.message });
    }

    // For other providers, use normal flow with API key
    const apiKey = clientBaseUrl
      ? clientApiKey || ''
      : resolveImageApiKey(providerId, clientApiKey);
    const baseUrl = clientBaseUrl ? clientBaseUrl : resolveImageBaseUrl(providerId, clientBaseUrl);

    if (!apiKey) {
      return apiError('MISSING_API_KEY', 400, 'No API key configured');
    }

    const result = await testImageConnectivity({
      providerId,
      apiKey,
      baseUrl,
      model,
    });

    if (!result.success) {
      return apiError('UPSTREAM_ERROR', 500, result.message);
    }

    return apiSuccess({ message: result.message });
  } catch (err) {
    log.error('Unhandled error in verify-image-provider:', err);
    const errorMessage = err instanceof Error ? err.message : String(err);
    return apiError('INTERNAL_ERROR', 500, `Connectivity test error: ${errorMessage}`);
  }
}
