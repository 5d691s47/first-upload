import { env } from 'cloudflare:workers';
import { handleFriendsRequest } from '../../../server/friends.mjs';
export const dynamic = 'force-dynamic';
export const GET = (request:Request) => handleFriendsRequest(request, env);
export const POST = (request:Request) => handleFriendsRequest(request, env);
export const DELETE = (request:Request) => handleFriendsRequest(request, env);
