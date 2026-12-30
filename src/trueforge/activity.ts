import type { TrueForge, TrueForgeApi } from '@truefoundry/trueforge-sdk';
import { z } from 'zod';

const EVENT_PAGE_SIZE = 20;
const MAX_STEPS = 3;

const toolArgumentsSchema = z.object({
  intent: z.string().optional(),
  command: z.string().optional(),
  question: z.string().optional(),
});

export interface ActivityStep {
  id: string;
  text: string;
}

function getMessageText(content: TrueForgeApi.ModelMessageEvent['content']): string {
  if (!content) return '';
  if (typeof content === 'string') return content.trim();
  return content
    .map(part => ('text' in part ? part.text : ''))
    .join('')
    .trim();
}

function parseToolArguments(json: string) {
  try {
    return toolArgumentsSchema.parse(JSON.parse(json));
  } catch {
    return {};
  }
}

function describeToolCall({ toolInfo, function: call }: TrueForgeApi.ToolCall): string {
  const { intent, command, question } = parseToolArguments(call.arguments);
  return intent ?? command ?? question ?? `Using ${toolInfo.name}`;
}

function stripMarkdown(text: string): string {
  return text.replace(/\*\*|`|^#+\s+/gm, '');
}

function describeEvent(event: TrueForgeApi.SessionEvent): string | null {
  switch (event.type) {
    case 'model.message':
      return (
        [...new Set(event.toolCalls?.map(describeToolCall))].join(', ') ||
        stripMarkdown(getMessageText(event.content)) ||
        null
      );
    case 'tool.approval_required':
      return 'Waiting for your approval';
    case 'tool.response_required':
      return 'Waiting for your answer';
    case 'mcp.auth_required':
      return `Sign in needed: ${event.mcpServers.map(server => server.name).join(', ')}`;
    case 'thread.created':
      return `Started subagent: ${event.title}`;
    case 'thread.done':
      return `Subagent finished: ${event.title}`;
    case 'sandbox.created':
      return 'Sandbox ready';
    case 'turn.done':
      return event.state.status === 'error' ? event.state.message : null;
    default:
      return null;
  }
}

/** Latest steps of a session, newest first. */
export async function getRecentSteps(client: TrueForge, sessionId: string): Promise<ActivityStep[]> {
  const page = await client.sessions.listEvents(sessionId, { limit: EVENT_PAGE_SIZE });
  return page.data
    .flatMap(({ event }) => {
      const text = describeEvent(event);
      return text ? [{ id: event.id, text }] : [];
    })
    .slice(0, MAX_STEPS);
}
