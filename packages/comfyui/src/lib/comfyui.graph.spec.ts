import { describe, expect, it } from 'vitest';
import { ComfyError } from './comfyui.error';
import { comfyGraphNodeIdOf, comfyGraphTitles, type ComfyGraph, fillComfyGraph, isComfyGraphLink, requireComfyGraphNode } from './comfyui.graph';

const GRAPH: ComfyGraph = {
  '1': { class_type: 'PrimitiveString', inputs: { value: 'a pier' }, _meta: { title: 'Scene' } },
  '2': { class_type: 'KSampler', inputs: { seed: 1, steps: 8, positive: ['1', 0] }, _meta: { title: 'Sampler' } },
  '3': { class_type: 'PreviewImage', inputs: { images: ['2', 0] }, _meta: { title: 'Preview' } },
  '4': { class_type: 'PrimitiveString', inputs: { value: 'second' }, _meta: { title: 'Scene' } },
  '5': { class_type: 'SaveImage', inputs: { images: ['2', 0] } }
};

describe('titles', () => {
  it('should be listed in node order, and find the first node', () => {
    expect(comfyGraphTitles(GRAPH)).toEqual(['Scene', 'Sampler', 'Preview', 'Scene']);
    expect(comfyGraphNodeIdOf(GRAPH, 'Scene')).toBe('1');
    expect(comfyGraphNodeIdOf(GRAPH, 'Nothing')).toBeUndefined();
  });
});

describe('isComfyGraphLink()', () => {
  it('should tell a link from a literal', () => {
    expect(isComfyGraphLink(['1', 0])).toBe(true);
    expect([[1, 0], ['1', '0'], ['1'], ['1', 0, 0], '1', null].some(isComfyGraphLink)).toBe(false);
  });
});

describe('requireComfyGraphNode()', () => {
  it('should answer the node and its id', () => {
    expect(requireComfyGraphNode({ graph: GRAPH, title: 'Sampler', classTypes: ['KSampler'] })).toEqual({ id: '2', node: GRAPH['2'] });
  });

  it('should refuse a title the graph lacks, and a node of another class', () => {
    const lacks = () => requireComfyGraphNode({ graph: GRAPH, title: 'Style', classTypes: ['PrimitiveString'] });
    expect(lacks).toThrow(ComfyError);
    expect(lacks).toThrow("'Style' is not a node title in this graph (titles: Scene, Sampler, Preview, Scene)");

    const mapped = () => requireComfyGraphNode({ graph: GRAPH, title: 'Scene', classTypes: ['KSampler', 'KSamplerAdvanced'], mapError: ({ failure }) => new Error(JSON.stringify(failure)) });
    expect(mapped).toThrow('{"kind":"graph-node","title":"Scene","problem":"is a PrimitiveString node, not KSampler / KSamplerAdvanced"}');
  });
});

describe('fillComfyGraph()', () => {
  it('should write onto a copy, and leave out the dropped titles', () => {
    const before = structuredClone(GRAPH);
    const filled = fillComfyGraph({
      graph: GRAPH,
      fills: [
        { title: 'Scene', classTypes: ['PrimitiveString'], inputs: { value: 'a field' } },
        { title: 'Sampler', classTypes: ['KSampler'], inputs: { seed: 7 } },
        { title: 'Sampler', classTypes: ['KSampler'], inputs: { steps: 20 } }
      ],
      dropTitles: ['Preview', 'Nothing']
    });

    expect(filled).toEqual({ '1': { ...GRAPH['1'], inputs: { value: 'a field' } }, '2': { ...GRAPH['2'], inputs: { seed: 7, steps: 20, positive: ['1', 0] } }, '4': GRAPH['4'], '5': GRAPH['5'] });
    expect(GRAPH).toEqual(before);
    expect(filled['4']).not.toBe(GRAPH['4']);
  });

  it('should refuse to fill a node it dropped, or one of another class', () => {
    expect(() => fillComfyGraph({ graph: GRAPH, fills: [{ title: 'Preview', classTypes: ['PreviewImage'], inputs: {} }], dropTitles: ['Preview'] })).toThrow("'Preview' is not a node title in this graph");
    expect(() => fillComfyGraph({ graph: GRAPH, fills: [{ title: 'Preview', classTypes: ['SaveImage'], inputs: {} }], mapError: () => new RangeError('mapped') })).toThrow(RangeError);
  });
});
