import type { DuplicateCandidate, DuplicateCluster } from './perceptualHash';

export interface HashImageInput {
  id: number;
  url: string;
}

export interface HashImageOutput {
  id: number;
  hashHex: string | null;
}

export type WorkerInboundMessage =
  | { type: 'SET_TIMER'; id: number; delayMs: number }
  | { type: 'CLEAR_TIMER'; id: number }
  | {
      type: 'HASH_IMAGES';
      jobId: string;
      items: HashImageInput[];
      concurrency: number;
      maxRetries: number;
    }
  | { type: 'ABORT_JOB'; jobId: string }
  | {
      type: 'CLUSTER_DUPLICATES';
      jobId: string;
      items: DuplicateCandidate[];
      threshold: number;
    };

export type WorkerOutboundMessage =
  | { type: 'TIMER_FIRED'; id: number }
  | {
      type: 'HASH_PROGRESS';
      jobId: string;
      id: number;
      hashHex: string | null;
      failed: boolean;
      processed: number;
      total: number;
    }
  | {
      type: 'HASH_DONE';
      jobId: string;
      results: HashImageOutput[];
      failedIds: number[];
      aborted: boolean;
    }
  | {
      type: 'CLUSTER_DONE';
      jobId: string;
      groups: DuplicateCluster[];
    }
  | {
      type: 'WORKER_ERROR';
      jobId: string;
      message: string;
    };
