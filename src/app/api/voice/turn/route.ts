import { getVoiceService, getLimiters } from '@/server/container';
import { jsonResponse, readJson, toErrorResponse } from '@/server/http';
import { turnBody } from '@/server/api-schemas';
import { requireWorkspace } from '@/server/workspace';

export const dynamic = 'force-dynamic';

/** Processes one spoken turn. Only the confirmation-controlled engine path can write a transaction. */
export async function POST(request: Request): Promise<Response> {
  try {
    const workspaceId = requireWorkspace(request);
    getLimiters().turn.check(workspaceId);
    const body = await readJson(request, turnBody);
    const view = await getVoiceService().handleTurn({ workspaceId, ...body });
    return jsonResponse(view);
  } catch (error) {
    return toErrorResponse(error);
  }
}
