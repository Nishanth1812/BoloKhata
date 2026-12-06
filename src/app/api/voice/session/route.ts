import { randomUUID } from 'node:crypto';
import { getVoiceService, getWorkspaceSecret, getLimiters } from '@/server/container';
import { clientKey, jsonResponse, readJson, toErrorResponse } from '@/server/http';
import { startSessionBody } from '@/server/api-schemas';
import { verifyWorkspaceCookie, workspaceCookie } from '@/server/workspace';

export const dynamic = 'force-dynamic';

/** Starts a voice session. Issues a signed workspace cookie on first use; the client never supplies a workspace id. */
export async function POST(request: Request): Promise<Response> {
  try {
    const secret = getWorkspaceSecret();
    getLimiters().session.check(clientKey(request));
    const body = await readJson(request, startSessionBody);
    const existing = verifyWorkspaceCookie(request.headers.get('cookie'), secret);
    const workspaceId = existing ?? randomUUID();
    const view = await getVoiceService().startSession({ workspaceId, language: body.language, provisionWorkspace: !existing });
    return jsonResponse(view, 201, existing ? {} : { 'Set-Cookie': workspaceCookie(workspaceId, secret, request.url) });
  } catch (error) {
    return toErrorResponse(error);
  }
}
