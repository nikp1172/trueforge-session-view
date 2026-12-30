import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ConnectScreen } from './components/ConnectScreen';
import { Deck } from './components/Deck';
import {
  connectUser,
  disconnectUser,
  hydrateStoredConnection,
  isAutoConnectEnabled,
  subscribeToOtherTabs,
} from './storage/localStorage';
import type { Connection } from './storage/schemas';
import { DEFAULT_BASE_URL, describeError, verifyConnection } from './trueforge/client';

async function connectWithBrowserCookies(): Promise<Connection> {
  const connection: Connection = { baseUrl: DEFAULT_BASE_URL };
  await verifyConnection(connection);
  await connectUser(connection);
  return connection;
}

export function App() {
  const queryClient = useQueryClient();
  const [hydrated, setHydrated] = useState(false);
  const [connection, setConnection] = useState<Connection | null>(null);

  const [connectError, setConnectError] = useState<string | null>(null);

  useEffect(() => {
    const loadConnection = async () => {
      try {
        const saved = await hydrateStoredConnection();
        setConnection(saved ?? ((await isAutoConnectEnabled()) ? await connectWithBrowserCookies() : null));
      } catch (error) {
        setConnectError(describeError(error));
      } finally {
        setHydrated(true);
      }
    };
    void loadConnection();
  }, []);

  useEffect(() => subscribeToOtherTabs('connection', () => window.location.reload()), []);

  const connect = async (next: Connection) => {
    await connectUser(next);
    setConnection(next);
  };

  const disconnect = () => {
    disconnectUser();
    queryClient.clear();
    setConnectError(null);
    setConnection(null);
  };

  if (!hydrated) {
    return <p className="p-6 text-sm text-muted">Loading…</p>;
  }

  return connection ? (
    <Deck connection={connection} onDisconnect={disconnect} />
  ) : (
    <ConnectScreen initialError={connectError} onConnect={next => void connect(next)} />
  );
}
