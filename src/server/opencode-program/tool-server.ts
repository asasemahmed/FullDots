// Offers the tools of a Dot to OpenCode's program, over MCP on this computer only. A call is not carried
// out here: it goes back to FullDots as the model's reply, and its result comes with the next request.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
} from '@modelcontextprotocol/sdk/types.js';
import type { ProgramTool } from './prompt.js';

export interface ToolServer {
  url: string;
  headers: Record<string, string>;
  close: () => void;
}

export async function startToolServer(
  tools: ProgramTool[],
  call: (tool: ProgramTool, args: unknown) => Promise<CallToolResult>,
): Promise<ToolServer> {
  // Any program on this computer can reach the port. Only the one that was told this may use it.
  const authorization = `Bearer ${randomBytes(32).toString('hex')}`;
  const answer = () => {
    const server = new Server(
      { name: 'fulldots', version: '2.0.0' },
      { capabilities: { tools: {} } },
    );
    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: tools.map(({ alias, description, inputSchema }) => ({
        name: alias,
        description,
        inputSchema,
      })),
    }));
    server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
      const tool = tools.find(({ alias }) => alias === params.name);
      if (!tool) throw new Error('There is no such tool.');
      return call(tool, params.arguments ?? {});
    });
    return server;
  };
  const http = createServer((request, response) => {
    const refuse = (status: number) => response.writeHead(status).end();
    if (request.headers.authorization !== authorization) return refuse(401);
    if (request.method !== 'POST') return refuse(405);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    answer()
      .connect(transport)
      .then(() => transport.handleRequest(request, response))
      .catch(() => {
        if (!response.headersSent) refuse(500);
      });
  });
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(0, '127.0.0.1', resolve);
  });
  const { port } = http.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    headers: { Authorization: authorization },
    close: () => {
      http.close();
      http.closeAllConnections();
    },
  };
}
