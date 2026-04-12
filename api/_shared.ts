import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleHttpRequest } from '../scripts/server/handlers.js';

export default function handler(request: IncomingMessage, response: ServerResponse) {
  return handleHttpRequest(request, response);
}
