export type SortRule = 'byOrder' | 'byDate' | 'byLikes' | 'byCommentsCnt' | 'byRandom';

export type DuplicateKeepCriterion = 'highestRes' | 'mostLikes' | 'oldest' | 'mostComments';

export type DuplicateDatePreference = 'older' | 'newer';

export type DuplicateKeepRule = DuplicateKeepCriterion | 'first';

export interface VkPhotoSize {
  type: string;
  url: string;
  width: number;
  height: number;
}

export interface VkPhoto {
  id: number;
  album_id: number;
  owner_id: number;
  date: number;
  text: string;
  sizes: VkPhotoSize[];
  likes: { count: number };
  comments: { count: number };
  reposts: { count: number };
  /** Original 0-based index within album for restoring 'byOrder' */
  originalIndex?: number;
}

export interface VkAlbum {
  id: number;
  owner_id: number;
  title: string;
  description: string;
  size: number;
}

export interface VkGroup {
  id: number;
  name: string;
  screen_name?: string;
  deactivated?: string;
}

export interface FilterCriteria {
  textQuery: string;
  dateFrom: string | null;
  dateTo: string | null;
  minLikes: number | null;
  minComments: number | null;
  duplicateAlbumId: number | null;
}

export interface UserPreferencesV1 {
  version: 1;
  language: 'auto' | 'ru' | 'en';
  sortRule: SortRule;
  reverseOrder: boolean;
  savedAlbumReverseOrder: boolean;
  filters: FilterCriteria;
  duplicateSimilarityThreshold: number;
  duplicateKeepRule: DuplicateKeepRule;
  duplicateKeepRuleOrder: DuplicateKeepCriterion[];
  duplicateKeepDatePreference: DuplicateDatePreference;
  duplicateIncludeWallProfile: boolean;
  thumbnailScale: number;
  showPhotoDetails: boolean;
  welcomed: boolean;
  favoriteReminderDismissed: boolean;
  dismissedTips: {
    savedAlbumCount: number;
    duplicatesCount: number;
  };
}

export type TaskType =
  | 'move_selected'
  | 'move_all'
  | 'reorder'
  | 'undo_move'
  | 'undo_reorder'
  | 'duplicate_scan'
  | 'preload_album'
  | 'export';

export type TaskStatus = 'idle' | 'running' | 'paused' | 'completed' | 'aborted' | 'failed';

export interface MovedPhotoRecord {
  photoId: number;
  fromAlbumId: number;
  toAlbumId: number;
}

export interface TaskCheckpoint {
  id: string;
  type: TaskType;
  status: 'running' | 'paused' | 'failed';
  ownerId: number;
  createdAt: number;
  updatedAt: number;
  totalItems: number;
  processedItems: number;
  failedItemIds: number[];
  payload: Record<string, unknown>;
  accumulatedUndoItems?: MovedPhotoRecord[];
}

export interface UndoRecord {
  id: string;
  createdAt: number;
  ownerId: number;
  type: 'move' | 'reorder';
  reversible: boolean;
  partialReversible?: boolean;
  nonReversibleCount?: number;
  nonReversibleReason?: 'service_album_source';
  summary: {
    totalMovedOrReordered: number;
    srcAlbumTitle: string;
    dstAlbumTitle?: string;
  };
  movedItems?: MovedPhotoRecord[];
  previousOrder?: {
    albumId: number;
    photoIds: number[];
  };
}

export interface MoveBatchItemResult {
  id: number;
  ok: boolean;
  errorCode?: number;
}

export interface MoveAllBatchResult {
  phCnt: number;
  movedIds: number[];
  errCnt: number;
}

export interface ReorderBatchResult {
  count: number;
  lastId: number;
  errorCode?: number;
}
