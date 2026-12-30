import type { TrueForge, TrueForgeApi } from '@truefoundry/trueforge-sdk';

const CODING_INSTRUCTIONS = `You are a coding agent working in a sandbox.
Explore the relevant code before you change it, and keep changes focused on the task.
Run the project's tests or build when they exist, and fix what you break.
Ask the user only when you cannot continue without an answer.
Finish with a short summary of what changed and how you checked it.`;

export const DEFAULT_AGENT_NAME = 'codeforge';

export interface LaunchOptions {
  agentNames: string[];
  models: TrueForgeApi.AvailableModel[];
  sandbox: TrueForgeApi.SandboxConfig;
}

async function getSandboxConfig(client: TrueForge): Promise<TrueForgeApi.SandboxConfig> {
  const { data: capabilities } = await client.server.getCapabilities();
  if (!capabilities.sandbox.enabled) return { enabled: false };
  if (!capabilities.sandbox.environments.enabled) return { enabled: true };

  const { data: environments } = await client.sandboxEnvironments.list();
  const ready = environments.filter(environment => environment.enabled && environment.status === 'ready');
  const environment = ready.find(({ isDefault }) => isDefault) ?? ready[0];
  return { enabled: true, ...(environment ? { environmentName: environment.name } : {}) };
}

async function listAgentNames(client: TrueForge): Promise<string[]> {
  const names: string[] = [];
  for await (const agent of await client.agents.list()) names.push(agent.name);
  return names;
}

export async function getLaunchOptions(client: TrueForge): Promise<LaunchOptions> {
  const [agentNames, models, sandbox] = await Promise.all([
    listAgentNames(client),
    client.models.list(),
    getSandboxConfig(client),
  ]);
  return {
    agentNames,
    models: models.data,
    sandbox,
  };
}

export function createCodingAgent(
  modelName: string,
  sandbox: TrueForgeApi.SandboxConfig,
): TrueForgeApi.CreateSessionAgent {
  return {
    spec: {
      model: { type: 'fixed', name: modelName },
      instructions: CODING_INSTRUCTIONS,
      config: { sandbox, askUserQuestions: { enabled: true } },
    },
  };
}

export interface LaunchedTurn {
  sessionId: string;
  turnId: string;
}

export async function launchAgent(
  client: TrueForge,
  agent: TrueForgeApi.CreateSessionAgent,
  task: string,
): Promise<LaunchedTurn> {
  const { data: session } = await client.sessions.create({ agent });
  const { data: turn } = await client.sessions.createTurn(session.id, {
    input: [{ type: 'user.message', content: task }],
  });
  return { sessionId: session.id, turnId: turn.id };
}
