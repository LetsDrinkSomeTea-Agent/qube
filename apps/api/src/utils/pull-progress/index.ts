/** One event of Docker's pull stream (the fields we read). */
export interface PullEvent {
  /** Layer id; absent for messages about the whole pull. */
  id?: string;
  status?: string;
  progressDetail?: { current?: number; total?: number };
}

export interface PullProgress {
  /** Bytes downloaded over all layers whose size is known. */
  current: number;
  total: number;
}

/** Download state per layer id. */
export type PullLayers = ReadonlyMap<string, PullProgress>;

const LAYER_DONE_STATUSES = ['Download complete', 'Pull complete'];

/**
 * Folds one pull event into the per-layer state (returns a new map).
 * Only the download counts: 'Downloading' sets the layer's bytes, 'Download complete' and
 * 'Pull complete' fill it up, and layers that 'Already exist' carry no download. Extracting
 * is ignored so the total never moves backwards.
 */
export function applyPullEvent(layers: PullLayers, event: PullEvent): PullLayers {
  const { id, status = '', progressDetail } = event;
  if (!id) return layers;

  const known = layers.get(id);
  const next = new Map(layers);
  if (status === 'Already exists') {
    next.delete(id);
  } else if (status === 'Downloading' && progressDetail?.total) {
    next.set(id, { current: progressDetail.current ?? 0, total: progressDetail.total });
  } else if (LAYER_DONE_STATUSES.includes(status) && known) {
    next.set(id, { current: known.total, total: known.total });
  } else {
    return layers;
  }
  return next;
}

/** Sum over all layers; undefined as long as no layer reported a size. */
export function sumPullProgress(layers: PullLayers): PullProgress | undefined {
  let current = 0;
  let total = 0;
  for (const layer of layers.values()) {
    current += layer.current;
    total += layer.total;
  }
  return total > 0 ? { current, total } : undefined;
}
