import { describe, expect, it } from 'vitest';
import { type ComfyGraph } from './comfyui.graph';
import { type ComfyUiWorkflow, comfyUiWorkflowOf, isComfyUiWorkflow } from './comfyui.workflow';

const GRAPH: ComfyGraph = {
  '1': { class_type: 'Resolution', inputs: { width: 512 } },
  '2': { class_type: 'KSampler', inputs: { seed: 1, steps: 8, width: ['1', 0] } },
  '3': { class_type: 'Boxes', inputs: { state: { __value__: [] } } },
  '4': { class_type: 'SaveImage', inputs: { images: ['2', 0], prefix: 'a' } }
};

const UI: ComfyUiWorkflow = {
  nodes: [
    { id: 1, type: 'Resolution', pos: [0, 0], outputs: [{ name: 'width', links: [10] }], widgets_values: [512], widgets_values_named: { width: 512 } },
    { id: 2, type: 'KSampler', pos: [10, 0], inputs: [{ name: 'width', link: 10 }], outputs: [{ name: 'image', links: [11] }], widgets_values: [1, 'randomize', 8, 512], widgets_values_named: { seed: 1, control_after_generate: 'randomize', steps: 8, width: 512 } },
    { id: 3, type: 'Boxes', inputs: [{ name: 'state', link: null }], widgets_values: [[]], widgets_values_named: { state: [] } },
    { id: 4, type: 'SaveImage', inputs: [{ name: 'images', link: 11 }], widgets_values: ['authored'] },
    { id: 9, type: 'Note', widgets_values: ['only in the UI'] }
  ],
  links: [
    [10, 1, 0, 2, 0, 'INT'],
    [11, 2, 0, 4, 0, 'IMAGE']
  ],
  groups: [{ title: 'All' }]
};

const nodeOf = (workflow: ComfyUiWorkflow | null | undefined, id: number) => workflow?.nodes.find((node) => node.id === id);

function graphWith(id: string, inputs: Readonly<Record<string, unknown>>): ComfyGraph {
  return { ...GRAPH, [id]: { ...GRAPH[id], inputs: { ...GRAPH[id].inputs, ...inputs } } };
}

describe('isComfyUiWorkflow()', () => {
  it('should tell a laid-out workflow from an API graph', () => {
    expect(isComfyUiWorkflow(UI)).toBe(true);
    expect([GRAPH, { nodes: [] }, null, 'text'].some(isComfyUiWorkflow)).toBe(false);
  });
});

describe('comfyUiWorkflowOf()', () => {
  it('should carry the values over by name, and fix the seed', () => {
    const before = structuredClone(UI);
    const out = comfyUiWorkflowOf(UI, graphWith('2', { seed: 77, steps: 20 }));
    expect(nodeOf(out, 2)).toMatchObject({ pos: [10, 0], widgets_values: [77, 'fixed', 20, 512], widgets_values_named: { seed: 77, control_after_generate: 'fixed', steps: 20, width: 512 } });
    expect(out?.links).toEqual(UI.links);
    expect(out?.['groups']).toEqual(UI['groups']);
    expect(nodeOf(out, 9)).toEqual(nodeOf(UI, 9));
    expect(UI).toEqual(before);
  });

  it('should unwrap a value that is no link, and leave a node without named values as authored', () => {
    const boxes = [{ x: 1 }];
    const out = comfyUiWorkflowOf(UI, graphWith('3', { state: { __value__: boxes } }));
    expect(nodeOf(out, 3)?.widgets_values).toEqual([boxes]);
    expect(nodeOf(out, 4)?.widgets_values).toEqual(['authored']);
  });

  it('should unlink an input the fill wrote a literal onto, on both ends', () => {
    const out = comfyUiWorkflowOf(UI, graphWith('2', { width: 768 }));
    expect(nodeOf(out, 2)?.inputs).toEqual([{ name: 'width', link: null }]);
    expect(nodeOf(out, 2)?.widgets_values_named?.['width']).toBe(768);
    expect(nodeOf(out, 1)?.outputs).toEqual([{ name: 'width', links: [] }]);
    expect(out?.links).toEqual([UI.links[1]]);
  });

  it('should keep the nodes the fill left out', () => {
    const { '3': _boxes, ...rest } = GRAPH;
    expect(comfyUiWorkflowOf(UI, rest)?.nodes).toHaveLength(UI.nodes.length);
  });

  it('should answer nothing when the workflow is not the one of the graph', () => {
    const lost = { ...GRAPH, '4': { class_type: 'SaveImage', inputs: {} } };
    const stale: Record<string, ComfyGraph> = {
      'a missing node': { ...GRAPH, '5': { class_type: 'Extra', inputs: {} } },
      'another class': { ...GRAPH, '1': { class_type: 'Other', inputs: {} } },
      'a rewired link': graphWith('4', { images: ['1', 0] }),
      'a link the workflow lacks': graphWith('3', { state: ['1', 0] }),
      'a lost link': lost
    };
    expect(Object.entries(stale).filter(([, graph]) => comfyUiWorkflowOf(UI, graph) != null)).toEqual([]);
  });
});
