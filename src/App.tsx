import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ConnectScreen } from './components/ConnectScreen';
import { Deck } from './components/Deck';
import {
  connectUser,
  disconnectUser,
  hydrateStoredConnection,
  subscribeToOtherTabs,
} from './storage/localStorage';
import type { Connection } from './storage/schemas';

export function App() {
  const queryClient = useQueryClient();
  const [hydrated, setHydrated] = useState(false);
  const [connection, setConnection] = useState<Connection | null>(null);

  useEffect(() => {
    void hydrateStoredConnection().then(loaded => {
      setConnection(loaded);
      setHydrated(true);
    });
  }, []);

  useEffect(() => subscribeToOtherTabs('connection', () => window.location.reload()), []);

  const connect = async (next: Connection) => {
    await connectUser(next);
    setConnection(next);
  };

  const disconnect = () => {
    disconnectUser();
    queryClient.clear();
    setConnection(null);
  };

  if (!hydrated) {
    return <p className="p-6 text-sm text-muted">Loading…</p>;
  }

  return connection ? (
    <Deck connection={connection} onDisconnect={disconnect} />
  ) : (
    <ConnectScreen onConnect={next => void connect(next)} />
  );
}
