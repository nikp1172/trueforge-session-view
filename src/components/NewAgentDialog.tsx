import type { TrueForge } from '@truefoundry/trueforge-sdk';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useStoredState } from '../storage/localStorage';
import { launchPreferencesSchema } from '../storage/schemas';
import { describeError } from '../trueforge/client';
import {
  createCodingAgent,
  DEFAULT_AGENT_NAME,
  getLaunchOptions,
  launchAgent,
  type LaunchedTurn,
} from '../trueforge/launchAgent';

interface NewAgentDialogProps {
  client: TrueForge;
  trueForgeUrl: string;
  onLaunched: (turn: LaunchedTurn) => void;
  onClose: () => void;
}

export function NewAgentDialog({ client, trueForgeUrl, onLaunched, onClose }: NewAgentDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [task, setTask] = useState('');
  const [preferences, setPreferences] = useStoredState('launchPreferences', launchPreferencesSchema, {
    agentName: null,
    modelName: '',
  });
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const { data: options, error: optionsError } = useQuery({
    queryKey: ['launchOptions'],
    queryFn: () => getLaunchOptions(client),
  });

  useEffect(() => dialogRef.current?.showModal(), []);

  const agentName = options?.agentNames.find(name => name === (preferences.agentName ?? DEFAULT_AGENT_NAME)) ?? '';
  const model = options?.models.find(({ name }) => name === preferences.modelName) ?? options?.models[0];
  const needsModel = options !== undefined && !agentName && !model;
  const canLaunch = options !== undefined && !needsModel && task.trim() !== '' && !launching;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!options || !canLaunch) return;
    const agent = agentName ? { name: agentName } : model && createCodingAgent(model.name, options.sandbox);
    if (!agent) return;
    setLaunching(true);
    setLaunchError(null);
    try {
      onLaunched(await launchAgent(client, agent, task.trim()));
    } catch (cause) {
      setLaunchError(describeError(cause));
      setLaunching(false);
    }
  };

  const error = launchError ?? (optionsError && describeError(optionsError));

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="new-agent-title"
      className="m-auto w-full max-w-xl rounded-xl border border-line bg-panel p-6 text-ink backdrop:bg-black/40"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <h2 id="new-agent-title" className="text-lg font-semibold">
          New agent
        </h2>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Task</span>
          <textarea
            className="field min-h-36 resize-y"
            autoFocus
            required
            placeholder="Clone github.com/acme/api and fix the flaky login test"
            value={task}
            onChange={event => setTask(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) event.currentTarget.form?.requestSubmit();
            }}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Agent</span>
            <select
              className="field"
              value={agentName}
              onChange={event => setPreferences({ ...preferences, agentName: event.target.value })}
            >
              <option value="">Basic coding agent</option>
              {options?.agentNames.map(name => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {!agentName && (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Model</span>
              <select
                className="field"
                value={model?.name ?? ''}
                disabled={!model}
                onChange={event => setPreferences({ ...preferences, modelName: event.target.value })}
              >
                {options?.models.map(({ name }) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {needsModel && (
          <p className="text-sm text-paused">
            TrueForge has no models yet.{' '}
            <a className="underline" href={trueForgeUrl} target="_blank" rel="noreferrer">
              Add one in TrueForge settings
            </a>
            , then reopen this dialog.
          </p>
        )}
        {!agentName && options && !options.sandbox.enabled && (
          <p className="text-sm text-paused">
            No sandbox is set up in TrueForge, so this agent can’t run commands or edit files.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-failed">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="button button-quiet" onClick={() => dialogRef.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={!canLaunch}>
            {launching ? 'Starting…' : 'Start agent'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
