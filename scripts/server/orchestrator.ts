import { createServer } from 'node:http';
import { scriptEnv } from '../lib/env';
import { handleHttpRequest } from './handlers';

const server = createServer((request, response) => {
  void handleHttpRequest(request, response);
});

server.listen(scriptEnv.orchestrator.port, () => {
  console.log(JSON.stringify({
    service: 'questfire-orchestrator',
    port: scriptEnv.orchestrator.port,
  }, null, 2));
});
