import { type FakeComfyAnswer } from './comfyui.test.type';

/**
 * The proxy is up and ComfyUI behind it is not: 502 on every route.
 *
 * @returns The answer.
 */
export const fakeComfyDeadProxyAnswer: FakeComfyAnswer = () => ({ status: 502, body: 'bad gateway' });

/**
 * Something else is at the address: an HTML page on every route.
 *
 * @returns The answer.
 */
export const fakeComfyHtmlPageAnswer: FakeComfyAnswer = () => ({ headers: { 'content-type': 'text/html' }, body: '<html>hello</html>' });

/**
 * An error that quotes the token it was sent, on every route.
 *
 * @param request - The request.
 * @returns The answer.
 */
export const fakeComfyTokenEchoAnswer: FakeComfyAnswer = (request) => ({ status: 500, body: `boom ${request.authorization}` });

/**
 * Makes an answer that redirects every route to another address.
 *
 * @param baseUrl - The other address.
 * @returns The answer.
 */
export function fakeComfyRedirectAnswer(baseUrl: string): FakeComfyAnswer {
  return ({ path }) => ({ status: 302, headers: { location: `${baseUrl}${path}` } });
}
