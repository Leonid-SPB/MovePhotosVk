import { VkApiEndpoints } from '../api/endpoints';
import { RateLimiter } from '../api/rateLimiter';
import { ReliableVkApiClient } from '../api/vkClient';
import type { VkBridgeAdapter } from '../platform/vkBridge';
import { PreferencesStore } from '../storage/preferencesStore';
import { createTaskDb, type TaskDb } from '../storage/taskDb';
import { TaskEngine } from '../tasks/taskEngine';
import { BackgroundWorkerClient } from '../workers/workerClient';

export interface AppRuntime {
  readonly bridge: VkBridgeAdapter;
  readonly worker: BackgroundWorkerClient;
  readonly rateLimiter: RateLimiter;
  readonly apiClient: ReliableVkApiClient;
  readonly endpoints: VkApiEndpoints;
  readonly preferencesStore: PreferencesStore;
  readonly taskDb: TaskDb;
  readonly taskEngine: TaskEngine;
  dispose(): void;
}

export interface CreateAppRuntimeOptions {
  bridge: VkBridgeAdapter;
  accessToken: string;
  isMobileWebView: boolean;
  onAuthRequired?: () => Promise<string | null>;
}

export function createAppRuntime(options: CreateAppRuntimeOptions): AppRuntime {
  const worker = new BackgroundWorkerClient();
  const timer = worker.createTimerAdapter();
  const rateLimiter = new RateLimiter({ timer });
  const apiClient = new ReliableVkApiClient({
    bridge: options.bridge,
    accessToken: options.accessToken,
    rateLimiter,
    timer,
    onAuthRequired: options.onAuthRequired,
  });
  const endpoints = new VkApiEndpoints(apiClient);
  const preferencesStore = new PreferencesStore(options.bridge);
  const taskDb = createTaskDb();
  const taskEngine = new TaskEngine({
    taskDb,
    isMobileWebView: options.isMobileWebView,
  });
  taskEngine.attachLifecycleHooks();

  return {
    bridge: options.bridge,
    worker,
    rateLimiter,
    apiClient,
    endpoints,
    preferencesStore,
    taskDb,
    taskEngine,
    dispose() {
      taskEngine.detachLifecycleHooks();
      rateLimiter.clearPending();
      worker.dispose();
    },
  };
}
