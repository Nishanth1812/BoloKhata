import { getLedgerQueries } from '@/server/container';
import { errorResponse, jsonResponse, toErrorResponse } from '@/server/http';
import { requireWorkspace } from '@/server/workspace';

export const dynamic = 'force-dynamic';
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

/** Newest-first ledger entries for the caller's workspace, bounded by `limit`. */
export async function GET(request: Request): Promise<Response> {
  try {
    const workspaceId = requireWorkspace(request);
    const params = new URL(request.url).searchParams;
    const unknown = [...new Set(params.keys())].filter(key => key !== 'limit');
    if (unknown.length) return errorResponse(400, 'invalid_request', 'Unknown query parameter.');
    const raw = params.get('limit');
    if (raw !== null && !/^[1-9]\d{0,2}$/.test(raw)) return errorResponse(400, 'invalid_request', 'Limit must be a whole number.');
    const limit = raw === null ? DEFAULT_LIMIT : Math.min(Number(raw), MAX_LIMIT);
    if (raw !== null && Number(raw) > MAX_LIMIT) return errorResponse(400, 'invalid_request', `Limit must be at most ${MAX_LIMIT}.`);
    return jsonResponse({ transactions: await getLedgerQueries().listTransactions(workspaceId, limit) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
