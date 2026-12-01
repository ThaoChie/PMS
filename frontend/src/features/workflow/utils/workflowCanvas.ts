export const NODE_Y = 100;
export const NODE_W = 130;
export const NODE_H = 44;

export function getDisplayStatusName(name: string, maxLen = 12): string {
  if (!name) return '';
  const trimmed = name.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1).trim()}…`;
}

export function computeTransitionCurveOffset(fromIdx: number, toIdx: number): number {
  const span = Math.abs(toIdx - fromIdx);
  if (span <= 1) return 28;
  return 28 + (span - 1) * 24;
}

export function computeWorkflowCanvasLayout(statusCount: number) {
  const PADDING_LEFT = 60;
  const PADDING_RIGHT = NODE_W + 50; // >= NODE_W + 40 đảm bảo mọi ô (từ ô đầu tới ô cuối) không bị cắt lẹm
  const minStep = 175;
  const maxSpan = Math.max(1, statusCount - 1);
  const maxCurveOffset = computeTransitionCurveOffset(0, maxSpan);
  const arcMargin = Math.max(96, Math.ceil(maxCurveOffset * 0.85) + 24);
  const nodeY = Math.max(NODE_Y, arcMargin);
  const svgH = nodeY + NODE_H + arcMargin;

  const svgW = Math.max(
    760,
    PADDING_LEFT + (statusCount > 1 ? (statusCount - 1) * minStep : NODE_W) + PADDING_RIGHT
  );

  const getNodeX = (index: number) => {
    if (statusCount <= 1) return PADDING_LEFT;
    const totalTrackW = svgW - PADDING_LEFT - PADDING_RIGHT;
    const step = totalTrackW / (statusCount - 1);
    return PADDING_LEFT + index * step;
  };

  return { svgW, svgH, nodeY, getNodeX, NODE_W, NODE_H, NODE_Y: nodeY, PADDING_LEFT, PADDING_RIGHT };
}

export interface TransitionGeometry {
  key: string;
  fromIdx: number;
  toIdx: number;
  startX: number;
  endX: number;
  curveOffset: number;
}

interface EndpointRef {
  transKey: string;
  nodeIdx: number;
  peerIdx: number;
  role: 'start' | 'end';
}

export function getTransitionKey(
  t: { id?: string; from?: string; to?: string },
  fallbackIdx?: number
): string {
  if (t.id) return String(t.id);
  const from = (t.from || '').trim().toLowerCase();
  const to = (t.to || '').trim().toLowerCase();
  return `${from}->${to}${fallbackIdx !== undefined ? `-${fallbackIdx}` : ''}`;
}

export function computeTransitionGeometries(
  statuses: Array<{ name: string }>,
  transitions: Array<{ id?: string; from?: string; to?: string }>,
  getNodeX: (index: number) => number
): Map<string, TransitionGeometry> {
  const result = new Map<string, TransitionGeometry>();
  const sideBuckets = new Map<string, EndpointRef[]>();

  const validItems: Array<{
    key: string;
    fromIdx: number;
    toIdx: number;
    curveOffset: number;
  }> = [];

  transitions.forEach((t, idx) => {
    if (!t?.from || !t?.to) return;
    const fromIdx = statuses.findIndex(
      (s) => (s.name || '').trim().toLowerCase() === t.from!.trim().toLowerCase()
    );
    const toIdx = statuses.findIndex(
      (s) => (s.name || '').trim().toLowerCase() === t.to!.trim().toLowerCase()
    );
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;

    const key = getTransitionKey(t, idx);
    const isForward = toIdx > fromIdx;
    const side = isForward ? 'bottom' : 'top';
    const curveOffset = computeTransitionCurveOffset(fromIdx, toIdx);

    validItems.push({ key, fromIdx, toIdx, curveOffset });

    const startBucketKey = `${fromIdx}:${side}`;
    if (!sideBuckets.has(startBucketKey)) sideBuckets.set(startBucketKey, []);
    sideBuckets.get(startBucketKey)!.push({
      transKey: key,
      nodeIdx: fromIdx,
      peerIdx: toIdx,
      role: 'start',
    });

    const endBucketKey = `${toIdx}:${side}`;
    if (!sideBuckets.has(endBucketKey)) sideBuckets.set(endBucketKey, []);
    sideBuckets.get(endBucketKey)!.push({
      transKey: key,
      nodeIdx: toIdx,
      peerIdx: fromIdx,
      role: 'end',
    });
  });

  const anchorPositions = new Map<string, number>();

  sideBuckets.forEach((endpoints, bucketKey) => {
    const nodeIdx = endpoints[0].nodeIdx;
    endpoints.sort((a, b) => {
      const aIsLeft = a.peerIdx < nodeIdx;
      const bIsLeft = b.peerIdx < nodeIdx;
      if (aIsLeft !== bIsLeft) return aIsLeft ? -1 : 1;

      if (aIsLeft) {
        if (a.peerIdx !== b.peerIdx) return a.peerIdx - b.peerIdx;
      } else {
        if (a.peerIdx !== b.peerIdx) return b.peerIdx - a.peerIdx;
      }

      if (a.role !== b.role) return a.role === 'end' ? -1 : 1;
      return a.transKey.localeCompare(b.transKey);
    });

    const count = endpoints.length;
    const maxSpread = 76; // Giữ trong [NODE_W/2 - 38, NODE_W/2 + 38]
    const step = count > 1 ? Math.min(14, maxSpread / (count - 1)) : 0;
    const baseCenter = getNodeX(nodeIdx) + NODE_W / 2;

    endpoints.forEach((ep, i) => {
      const offsetX = count > 1 ? (i - (count - 1) / 2) * step : 0;
      anchorPositions.set(`${ep.transKey}:${ep.role}:${bucketKey}`, baseCenter + offsetX);
    });
  });

  validItems.forEach((item) => {
    const side = item.toIdx > item.fromIdx ? 'bottom' : 'top';
    const startX =
      anchorPositions.get(`${item.key}:start:${item.fromIdx}:${side}`) ??
      getNodeX(item.fromIdx) + NODE_W / 2;
    const endX =
      anchorPositions.get(`${item.key}:end:${item.toIdx}:${side}`) ??
      getNodeX(item.toIdx) + NODE_W / 2;

    result.set(item.key, {
      key: item.key,
      fromIdx: item.fromIdx,
      toIdx: item.toIdx,
      startX,
      endX,
      curveOffset: item.curveOffset,
    });
  });

  return result;
}
