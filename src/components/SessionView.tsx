import { TrueForgeUI, type AgentConfig, type SlotOverrides, type TrueForgeServerConfig } from '@truefoundry/trueforge-ui';
import { toUiAgentSpec } from '@truefoundry/trueforge-ui/plugins/trueforge-agent-server-adapter';
import { useMemo, useState } from 'react';
import type { Connection } from '../storage/schemas';
import { createUiServerConfig } from '../trueforge/client';
import type { Session } from '../trueforge/sessions';

function getAgentConfig({ agent, id }: Session): AgentConfig {
  return agent.type === 'reference'
    ? { mode: 'SingleAgent', name: agent.name ?? id }
    : { mode: 'AgentComposer', defaultAgentSpec: toUiAgentSpec(agent.spec) };
}

// New Chat would leave the selected card pointing at another conversation, and Share links use this app's origin.
const HIDDEN_CONTROLS: SlotOverrides = {
  ClearChatButton: () => null,
  ShareChatButton: () => null,
};

interface SessionViewProps {
  connection: Connection;
  session: Session;
}

export default function SessionView({ connection, session }: SessionViewProps) {
  const server = useMemo<TrueForgeServerConfig>(() => createUiServerConfig(connection), [connection]);
  // Fixed for the life of the view: polling replaces `session`, and a new config would reset the chat.
  const [agentConfig] = useState(() => getAgentConfig(session));

  return (
    <TrueForgeUI
      server={server}
      layout="drawer"
      overrides={HIDDEN_CONTROLS}
      initialSessionId={session.id}
      agentConfig={agentConfig}
      onboarding={false}
      className="h-full min-h-0"
    />
  );
}
