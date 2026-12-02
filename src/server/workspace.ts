import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { getWorkspaceSecret } from './container';
import { HttpError } from './errors';

export const WORKSPACE_COOKIE = 'bk_workspace';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mac(workspaceId: string, secret: string): string {
  return createHmac('sha256', secret).update(`bolokhata-workspace:${workspaceId}`).digest('base64url');
}

/** Returns the verified workspace id from the cookie, or null when missing or tampered. */
export function verifyWorkspaceCookie(header: string | null, secret: string): string | null {
  if (!header) return null;
  const pair = header.split(';').map(part => part.trim()).find(part => part.startsWith(`${WORKSPACE_COOKIE}=`));
  if (!pair) return null;
  const value = pair.slice(WORKSPACE_COOKIE.length + 1);
  const dot = value.lastIndexOf('.');
  if (dot < 0) return null;
  const id = value.slice(0, dot);
  const signature = Buffer.from(value.slice(dot + 1));
  if (!UUID.test(id)) return null;
  const expected = Buffer.from(mac(id, secret));
  return signature.length === expected.length && timingSafeEqual(signature, expected) ? id : null;
}

export function newWorkspaceId(): string {
  return randomUUID();
}

export function workspaceCookie(workspaceId: string, secret: string, requestUrl: string): string {
  const host = new URL(requestUrl).hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  return [`${WORKSPACE_COOKIE}=${workspaceId}.${mac(workspaceId, secret)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax',
    `Max-Age=${MAX_AGE_SECONDS}`, ...(local ? [] : ['Secure'])].join('; ');
}

/** Fails closed: a missing secret raises NotConfiguredError (503) before any cookie is trusted. */
export function requireWorkspace(request: Request): string {
  const workspaceId = verifyWorkspaceCookie(request.headers.get('cookie'), getWorkspaceSecret());
  if (!workspaceId) throw new HttpError(401, 'unauthorized', 'A valid workspace session is required.');
  return workspaceId;
}
