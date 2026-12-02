import { getLedgerQueries } from '@/server/container';
import { errorResponse, jsonResponse, toErrorResponse } from '@/server/http';
import { requireWorkspace } from '@/server/workspace';

export const dynamic = 'force-dynamic';

/** Customers in the caller's workspace with balances derived from persisted transactions. */
export async function GET(request: Request): Promise<Response> {
  try {
    const workspaceId = requireWorkspace(request);
    if (new URL(request.url).search) return errorResponse(400, 'invalid_request', 'This endpoint takes no query parameters.');
    return jsonResponse({ customers: await getLedgerQueries().listCustomers(workspaceId) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
