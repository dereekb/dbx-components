import { type ComfyGraph, type ComfyGraphNode, isComfyGraphLink } from './comfyui.graph';
import { type Maybe } from './comfyui.maybe';

/**
 * What a seed's `control_after_generate` widget may say to change the seed. {@link comfyUiWorkflowOf} sets it to `fixed`, so a reopened picture keeps its seed.
 */
export const COMFY_UI_SEED_CONTROLS: ReadonlyArray<string> = ['randomize', 'increment', 'decrement'];

/**
 * One input slot of a UI node.
 */
export interface ComfyUiNodeInput {
  readonly name: string;
  readonly type?: string;
  readonly link?: Maybe<number>;
  readonly [key: string]: unknown;
}

/**
 * One output slot of a UI node.
 */
export interface ComfyUiNodeOutput {
  readonly name?: string;
  readonly links?: Maybe<ReadonlyArray<number>>;
  readonly [key: string]: unknown;
}

/**
 * One node of a UI-format workflow (the fields this package reads; the rest pass through).
 */
export interface ComfyUiNode {
  readonly id: number;
  readonly type: string;
  readonly inputs?: ReadonlyArray<ComfyUiNodeInput>;
  readonly outputs?: ReadonlyArray<ComfyUiNodeOutput>;
  readonly widgets_values?: unknown;
  /**
   * The widget values by name, in widget order. Newer ComfyUI frontends save it beside `widgets_values`. {@link comfyUiWorkflowOf} carries values only onto
   * nodes that have it: any other node keeps its authored values.
   */
  readonly widgets_values_named?: Readonly<Record<string, unknown>>;
  readonly [key: string]: unknown;
}

/**
 * One link of a UI-format workflow: `[id, originId, originSlot, targetId, targetSlot, type]`.
 */
export type ComfyUiLink = readonly [number, number, number, number, number, string];

/**
 * A UI-format ComfyUI workflow (the fields this package reads; groups, extra and the rest pass through).
 */
export interface ComfyUiWorkflow {
  readonly nodes: ReadonlyArray<ComfyUiNode>;
  readonly links: ReadonlyArray<ComfyUiLink>;
  readonly [key: string]: unknown;
}

/**
 * Whether a parsed JSON value has a UI workflow's shape (`nodes` and `links` arrays).
 *
 * @param value - The parsed JSON.
 * @returns True for a UI workflow.
 */
export function isComfyUiWorkflow(value: unknown): value is ComfyUiWorkflow {
  return value != null && typeof value === 'object' && Array.isArray((value as Record<string, unknown>)['nodes']) && Array.isArray((value as Record<string, unknown>)['links']);
}

/**
 * The links a filled graph node replaced with a literal.
 *
 * @param node - The laid-out node.
 * @param inputs - The inputs of the graph's node.
 * @param linkById - The workflow's links.
 * @returns Their ids, or undefined when the two nodes are not wired alike.
 */
function replacedLinksOf(node: ComfyUiNode, inputs: ComfyGraphNode['inputs'], linkById: ReadonlyMap<number, ComfyUiLink>): Maybe<ReadonlyArray<number>> {
  const replaced: number[] = [];

  const isWiredAlike = (node.inputs ?? []).every((input) => {
    const value = inputs[input.name];
    const link = input.link == null ? undefined : linkById.get(input.link);
    let alike: boolean;

    if (link == null) {
      alike = !isComfyGraphLink(value);
    } else if (isComfyGraphLink(value)) {
      alike = value[0] === String(link[1]) && value[1] === link[2];
    } else {
      alike = value !== undefined; // else the graph lost a wired input
      replaced.push(link[0]);
    }

    return alike;
  });

  return isWiredAlike ? replaced : undefined;
}

/**
 * A laid-out node's widget values, with those of a filled graph node written over them by name.
 *
 * @param node - The laid-out node.
 * @param inputs - The inputs of the graph's node.
 * @returns The fields to set. None for a node without named values.
 */
function filledWidgetsOf(node: ComfyUiNode, inputs: ComfyGraphNode['inputs']): Pick<ComfyUiNode, 'widgets_values' | 'widgets_values_named'> {
  const authored = node.widgets_values_named;
  let widgets: Pick<ComfyUiNode, 'widgets_values' | 'widgets_values_named'> = {};

  if (authored != null) {
    const valueOf = (name: string, authoredValue: unknown): unknown => {
      const value = inputs[name];
      let filled = authoredValue;

      if (value === undefined) {
        filled = typeof authoredValue === 'string' && COMFY_UI_SEED_CONTROLS.includes(authoredValue) ? 'fixed' : authoredValue;
      } else if (!isComfyGraphLink(value)) {
        // The API format wraps a list in `__value__`, so that it is not read as a link.
        filled = value != null && typeof value === 'object' && '__value__' in value ? value.__value__ : value;
      }

      return filled;
    };

    const named = Object.fromEntries(Object.entries(authored).map(([name, value]) => [name, valueOf(name, value)]));
    widgets = { widgets_values: Object.values(named), widgets_values_named: named };
  }

  return widgets;
}

/**
 * Carries a filled graph's values onto a copy of its laid-out workflow, so that a picture reopens in ComfyUI with its layout. Neither input is changed.
 *
 * Only values carry over, by node id, and only onto nodes with `widgets_values_named`. A literal the fill wrote where the workflow has a link unlinks that
 * input in the copy. Nodes the graph no longer has stay in the copy: the graph itself is the record of what ran.
 *
 * @param ui - The laid-out workflow.
 * @param graph - The filled graph, as it is sent.
 * @returns The copy, or undefined when the workflow no longer matches the graph (a node missing or of another class, or a link wired differently), so a stale
 *   workflow never shows wiring that did not run.
 */
export function comfyUiWorkflowOf(ui: ComfyUiWorkflow, graph: ComfyGraph): Maybe<ComfyUiWorkflow> {
  const nodeById = new Map(ui.nodes.map((node) => [String(node.id), node]));
  const linkById = new Map(ui.links.map((link) => [link[0], link]));
  const replaced = new Set<number>();

  const matches = Object.entries(graph).every(([id, { class_type: classType, inputs }]) => {
    const node = nodeById.get(id);
    const links = node?.type === classType ? replacedLinksOf(node, inputs, linkById) : undefined;
    links?.forEach((link) => replaced.add(link));
    return links != null;
  });

  let workflow: Maybe<ComfyUiWorkflow>;

  if (matches) {
    const nodes = ui.nodes.map((node) => {
      const graphNode = graph[String(node.id)] as Maybe<ComfyGraphNode>;
      return {
        ...node,
        ...(node.inputs == null ? {} : { inputs: node.inputs.map((input) => (input.link != null && replaced.has(input.link) ? { ...input, link: null } : { ...input })) }),
        ...(node.outputs == null ? {} : { outputs: node.outputs.map((output) => (output.links == null ? { ...output } : { ...output, links: output.links.filter((link) => !replaced.has(link)) })) }),
        ...(graphNode == null ? {} : filledWidgetsOf(node, graphNode.inputs))
      };
    });

    workflow = { ...ui, nodes, links: ui.links.filter(([id]) => !replaced.has(id)) };
  }

  return workflow;
}
