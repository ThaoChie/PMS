import { describe, it, expect } from 'vitest';
import {
  computeWorkflowCanvasLayout,
  computeTransitionCurveOffset,
  computeTransitionGeometries,
  getDisplayStatusName,
  NODE_W,
} from '../features/workflow/utils/workflowCanvas';

describe('workflowCanvas layout and truncation', () => {
  it('ensures paddingRight >= NODE_W + 40 for any number of statuses', () => {
    for (const count of [1, 2, 3, 4, 5, 6, 8, 10]) {
      const layout = computeWorkflowCanvasLayout(count);
      expect(layout.PADDING_RIGHT).toBeGreaterThanOrEqual(NODE_W + 40);
    }
  });

  it('guarantees that every status node (from first to last) is fully visible inside svgW without being cut off', () => {
    for (const count of [1, 2, 3, 4, 5, 6, 7]) {
      const layout = computeWorkflowCanvasLayout(count);

      // First node check
      const firstX = layout.getNodeX(0);
      expect(firstX).toBeGreaterThanOrEqual(layout.PADDING_LEFT);

      // Last node check
      const lastIndex = count - 1;
      const lastX = layout.getNodeX(lastIndex);
      const lastRightEdge = lastX + layout.NODE_W;

      // The rightmost edge of the last box must have at least 40px margin from svgW
      expect(lastRightEdge).toBeLessThanOrEqual(layout.svgW - 40);
    }
  });

  it('correctly handles 4 and 5 statuses so that the last status has complete rounded corners inside svgW', () => {
    const layout5 = computeWorkflowCanvasLayout(5);
    const lastX = layout5.getNodeX(4);
    const lastRightEdge = lastX + layout5.NODE_W;

    // Must be fully inside viewBox with safety margin
    expect(lastRightEdge).toBeLessThan(layout5.svgW);
    expect(layout5.svgW - lastRightEdge).toBeGreaterThanOrEqual(50);
  });

  it('truncates long status names with ellipsis and leaves short names intact', () => {
    expect(getDisplayStatusName('To Do')).toBe('To Do');
    expect(getDisplayStatusName('In Progress')).toBe('In Progress');
    expect(getDisplayStatusName('Done')).toBe('Done');

    // Long names
    expect(getDisplayStatusName('Pending Approval')).toBe('Pending App…');
    expect(getDisplayStatusName('Chờ khách hàng duyệt')).toBe('Chờ khách h…');
    expect(getDisplayStatusName('')).toBe('');
  });

  it('tiers arrow curveOffset strictly by distance between statuses', () => {
    const span1 = computeTransitionCurveOffset(0, 1);
    const span2 = computeTransitionCurveOffset(0, 2);
    const span3 = computeTransitionCurveOffset(0, 3);
    const span4 = computeTransitionCurveOffset(0, 4);

    expect(span1).toBeLessThan(span2);
    expect(span2).toBeLessThan(span3);
    expect(span3).toBeLessThan(span4);
    expect(computeTransitionCurveOffset(3, 1)).toBe(span2);
  });

  it('expands svgH and nodeY for multi-status workflows so tallest curves stay inside viewBox', () => {
    for (const count of [4, 5, 6, 7]) {
      const layout = computeWorkflowCanvasLayout(count);
      const maxCurve = computeTransitionCurveOffset(0, count - 1);
      // Cubic Bezier peak is 0.75 * curveOffset from node edge
      const peakOffset = 0.75 * maxCurve;

      expect(layout.nodeY - peakOffset).toBeGreaterThan(10);
      expect(layout.nodeY + layout.NODE_H + peakOffset).toBeLessThan(layout.svgH - 10);
    }
  });

  it('spreads anchor points on the same node edge without overlapping or overflowing node width', () => {
    const statuses = [
      { name: 'To Do' },
      { name: 'In Progress' },
      { name: 'Review' },
      { name: 'Done' },
    ];
    const transitions = [
      { id: 't1', from: 'To Do', to: 'In Progress' },
      { id: 't2', from: 'To Do', to: 'Review' },
      { id: 't3', from: 'To Do', to: 'Done' },
      { id: 't4', from: 'Done', to: 'To Do' },
      { id: 't5', from: 'Review', to: 'To Do' },
    ];
    const layout = computeWorkflowCanvasLayout(statuses.length);
    const geometries = computeTransitionGeometries(statuses, transitions, layout.getNodeX);

    const t1 = geometries.get('t1')!;
    const t2 = geometries.get('t2')!;
    const t3 = geometries.get('t3')!;
    const t4 = geometries.get('t4')!;
    const t5 = geometries.get('t5')!;

    // Start anchors on bottom of "To Do" (node 0) must all be distinct and inside [x, x + NODE_W]
    const todoX = layout.getNodeX(0);
    expect(new Set([t1.startX, t2.startX, t3.startX]).size).toBe(3);
    for (const sx of [t1.startX, t2.startX, t3.startX]) {
      expect(sx).toBeGreaterThan(todoX);
      expect(sx).toBeLessThan(todoX + NODE_W);
    }

    // End anchors on top of "To Do" (backward transitions t4, t5) must also be distinct
    expect(t4.endX).not.toBe(t5.endX);
    expect(t4.curveOffset).toBeGreaterThan(t5.curveOffset);
  });
});
