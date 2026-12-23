import { ComfyError, type ComfyErrorMapper } from './comfyui.error';
import { type Maybe } from './comfyui.maybe';
import { comfyFailureMessageOf } from './comfyui.message';

/**
 * One node of a graph in ComfyUI's API format.
 */
export interface ComfyGraphNode {
  readonly class_type: string;
  readonly inputs: Readonly<Record<string, unknown>>;
  readonly _meta?: { readonly title?: string };
}

/**
 * A graph in ComfyUI's API format ("Export (API)"), by node id.
 */
export type ComfyGraph = Readonly<Record<string, ComfyGraphNode>>;

/**
 * An input that reads another node: the node's id and the output slot.
 */
export type ComfyGraphLink = readonly [string, number];

/**
 * Whether an input's value is a link. Ids in the API format are strings, so a pair of numbers is a literal.
 *
 * @param value - The value.
 * @returns True for a link.
 */
export function isComfyGraphLink(value: unknown): value is ComfyGraphLink {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === 'string' && typeof value[1] === 'number';
}

/**
 * Every node title in a graph.
 *
 * @param graph - The graph.
 * @returns The titles, in node order.
 */
export function comfyGraphTitles(graph: ComfyGraph): ReadonlyArray<string> {
  return Object.values(graph)
    .map((node) => node._meta?.title)
    .filter((title): title is string => title != null);
}

/**
 * The id of the first node with a title.
 *
 * @param graph - The graph.
 * @param title - The title.
 * @returns The id, or undefined when no node has the title.
 */
export function comfyGraphNodeIdOf(graph: ComfyGraph, title: string): Maybe<string> {
  return Object.entries(graph).find(([, node]) => node._meta?.title === title)?.[0];
}

export interface RequireComfyGraphNodeInput {
  readonly graph: ComfyGraph;
  readonly title: string;
  /**
   * The node classes it may be.
   */
  readonly classTypes: ReadonlyArray<string>;
  readonly mapError?: Maybe<ComfyErrorMapper>;
}

/**
 * A node of a graph and its id.
 */
export interface ComfyGraphNodeWithId {
  readonly id: string;
  readonly node: ComfyGraphNode;
}

/**
 * The first node with a title, checked against the classes it may be.
 *
 * @param input - The graph, the title and the classes.
 * @returns The node and its id.
 * @throws {ComfyError} When no node has the title, or its node is of another class (`graph-node`).
 */
export function requireComfyGraphNode(input: RequireComfyGraphNodeInput): ComfyGraphNodeWithId {
  const { graph, title, classTypes, mapError } = input;
  const id = comfyGraphNodeIdOf(graph, title);
  const node = id == null ? undefined : graph[id];
  let problem: Maybe<string>;

  if (node == null) {
    problem = `is not a node title in this graph (titles: ${comfyGraphTitles(graph).join(', ')})`;
  } else if (!classTypes.includes(node.class_type)) {
    problem = `is a ${node.class_type} node, not ${classTypes.join(' / ')}`;
  }

  if (id == null || node == null || problem != null) {
    const failure = { kind: 'graph-node', title, problem: problem ?? '' } as const;
    const error = new ComfyError({ message: comfyFailureMessageOf(failure, {}), failure });
    throw mapError == null ? error : mapError(error);
  }

  return { id, node };
}

/**
 * What to write onto one titled node.
 */
export interface ComfyGraphFill {
  readonly title: string;
  /**
   * The node classes the values may land on.
   */
  readonly classTypes: ReadonlyArray<string>;
  /**
   * The inputs to set. The node's others stay.
   */
  readonly inputs: Readonly<Record<string, unknown>>;
}

export interface FillComfyGraphInput {
  readonly graph: ComfyGraph;
  readonly fills: ReadonlyArray<ComfyGraphFill>;
  /**
   * Titles whose nodes are left out of the copy. A title no node has is ignored.
   */
  readonly dropTitles?: Maybe<ReadonlyArray<string>>;
  readonly mapError?: Maybe<ComfyErrorMapper>;
}

/**
 * A copy of a graph with values written onto its nodes by title. The graph itself is not changed.
 *
 * @param input - The graph, what to write, and which nodes to leave out.
 * @returns The filled copy.
 * @throws {ComfyError} When a title to fill is absent, or its node is of another class (`graph-node`).
 */
export function fillComfyGraph(input: FillComfyGraphInput): ComfyGraph {
  const { graph, fills, dropTitles, mapError } = input;
  const dropped = new Set(dropTitles);
  const filled: Record<string, ComfyGraphNode> = {};

  Object.entries(graph).forEach(([id, node]) => {
    const title = node._meta?.title;

    if (title == null || !dropped.has(title)) {
      filled[id] = { ...node, inputs: { ...node.inputs } };
    }
  });

  fills.forEach(({ title, classTypes, inputs }) => {
    const { id, node } = requireComfyGraphNode({ graph: filled, title, classTypes, mapError });
    filled[id] = { ...node, inputs: { ...node.inputs, ...inputs } };
  });

  return filled;
}
