import { useState, type FormEvent } from 'react';
import { isExtensionEnvironment, requestTrueForgeHostPermission } from '../extension/chrome';
import type { Connection } from '../storage/schemas';
import { DEFAULT_BASE_URL, describeError, verifyConnection } from '../trueforge/client';

interface ConnectScreenProps {
  initialError: string | null;
  onConnect: (connection: Connection) => void;
}

export function ConnectScreen({ initialError, onConnect }: ConnectScreenProps) {
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE_URL);
  const [token, setToken] = useState('');
  const [error, setError] = useState(initialError);
  const [connecting, setConnecting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const connection: Connection = {
      baseUrl: baseUrl.trim().replace(/\/+$/, ''),
      ...(token.trim() ? { token: token.trim() } : {}),
    };
    setConnecting(true);
    setError(null);
    try {
      if (!(await requestTrueForgeHostPermission(connection.baseUrl))) {
        setError('Permission to access that TrueForge URL was not granted.');
        setConnecting(false);
        return;
      }
      await verifyConnection(connection);
      onConnect(connection);
    } catch (cause) {
      setError(describeError(cause));
      setConnecting(false);
    }
  };

  return (
    <main className="grid min-h-full place-items-center p-6">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-5">
        <h1 className="text-2xl font-semibold">Connect to TrueForge</h1>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Base URL</span>
          <input
            className="field"
            type="url"
            required
            value={baseUrl}
            onChange={event => setBaseUrl(event.target.value)}
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Token</span>
          <input
            className="field"
            type="password"
            autoComplete="off"
            value={token}
            onChange={event => setToken(event.target.value)}
          />
          <span className="block text-sm text-muted">
            {isExtensionEnvironment()
              ? 'Optional — leave empty to use your existing TrueForge browser cookies.'
              : 'Leave empty if login is off. Saved in this browser until you disconnect.'}
          </span>
        </label>
        {error && (
          <p role="alert" className="text-sm text-failed">
            {error}
          </p>
        )}
        <button type="submit" className="button button-primary w-full" disabled={connecting}>
          {connecting ? 'Connecting…' : 'Connect'}
        </button>
      </form>
    </main>
  );
}
