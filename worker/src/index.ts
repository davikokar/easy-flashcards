import { Env, githubStore } from './github';
import { MAX_BODY_CHARS, publishDeck } from './publish';
import { MAX_PACKAGE_REQUEST_BYTES, publishPackage } from './publishPackage';

function reply(status: number, body: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

class TooLargeError extends Error {}

// Counts the bytes as they stream by, because a chunked upload declares no length.
function limitBytes(body: ReadableStream<Uint8Array>, limit: number): ReadableStream<Uint8Array> {
  let total = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        total += chunk.byteLength;
        if (total > limit) {
          controller.error(new TooLargeError('request body over the limit'));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
}

function textField(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

// POST /package: multipart/form-data with `deck_id`, `author_uuid` and the zip as `package`.
// ADR-0025's `meta` part, a JSON object with the first two, is read too and wins when present.
async function handlePackage(request: Request, env: Env): Promise<Response> {
  const contentType = request.headers.get('Content-Type') ?? '';
  if (request.body === null || !contentType.toLowerCase().startsWith('multipart/form-data')) {
    return reply(400, { error: 'invalid_request' });
  }
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_PACKAGE_REQUEST_BYTES) {
    return reply(413, { error: 'too_large' });
  }

  let form: FormData;
  try {
    const limited = limitBytes(request.body, MAX_PACKAGE_REQUEST_BYTES);
    form = await new Response(limited, { headers: { 'Content-Type': contentType } }).formData();
  } catch (error) {
    return error instanceof TooLargeError
      ? reply(413, { error: 'too_large' })
      : reply(400, { error: 'invalid_request' });
  }

  let deckId = textField(form, 'deck_id');
  let authorUuid = textField(form, 'author_uuid');
  const meta = textField(form, 'meta');
  if (meta !== '') {
    try {
      const parsed = JSON.parse(meta) as { deck_id?: unknown; author_uuid?: unknown } | null;
      deckId = typeof parsed?.deck_id === 'string' ? parsed.deck_id : deckId;
      authorUuid = typeof parsed?.author_uuid === 'string' ? parsed.author_uuid : authorUuid;
    } catch {
      return reply(400, { error: 'invalid_request' });
    }
  }
  const part = form.get('package');
  if (part === null || typeof part === 'string') {
    return reply(400, { error: 'invalid_request' });
  }

  try {
    const zip = new Uint8Array(await part.arrayBuffer());
    const result = await publishPackage({ deckId, authorUuid }, zip, githubStore(env));
    return reply(result.status, result.body);
  } catch {
    return reply(502, { error: 'github_unavailable' });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') {
      return reply(405, { error: 'method_not_allowed' }, { Allow: 'POST' });
    }
    if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) {
      return reply(500, { error: 'not_configured' });
    }
    if (new URL(request.url).pathname.replace(/\/+$/, '') === '/package') {
      return handlePackage(request, env);
    }

    const declared = Number(request.headers.get('Content-Length') ?? 0);
    if (declared > MAX_BODY_CHARS * 4) {
      return reply(413, { error: 'too_large' });
    }

    try {
      const result = await publishDeck(await request.text(), githubStore(env));
      return reply(result.status, result.body);
    } catch {
      return reply(502, { error: 'github_unavailable' });
    }
  },
};
