import { getVoiceService } from '@/server/container';
import { errorResponse, jsonResponse, toErrorResponse } from '@/server/http';
import { sessionIdParam } from '@/server/api-schemas';
import { requireWorkspace } from '@/server/workspace';

export const dynamic = 'force-dynamic';

/** Recovers session state after an interruption. Scoped to the caller's workspace. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const workspaceId = requireWorkspace(request);
    const { id } = await context.params;
    const sessionId = sessionIdParam.safeParse(id);
    if (!sessionId.success) return errorResponse(400, 'invalid_request', 'Session id is invalid.');
    return jsonResponse(await getVoiceService().getSession({ workspaceId, sessionId: sessionId.data }));
  } catch (error) {
    return toErrorResponse(error);
  }
}
