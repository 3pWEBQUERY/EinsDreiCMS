/** Kleiner Client, der Anfragen direkt an den REST-Handler schickt – wie ein Browser oder eine App. */
export const ORIGIN = "http://localhost:3000";

export interface Client {
  cookie: string | undefined;
  bearer: string | undefined;
  request(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<{ status: number; body: unknown; headers: Headers }>;
}

export function createClient(handler: (request: Request) => Promise<Response>, options: { ip?: string } = {}): Client {
  const client: Client = {
    cookie: undefined,
    bearer: undefined,
    async request(method, path, body, headers = {}) {
      const init: RequestInit = {
        method,
        headers: {
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(method !== "GET" ? { origin: ORIGIN } : {}),
          ...(client.cookie ? { cookie: client.cookie } : {}),
          ...(client.bearer ? { authorization: `Bearer ${client.bearer}` } : {}),
          "x-forwarded-for": options.ip ?? "203.0.113.10",
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      };
      const response = await handler(new Request(`${ORIGIN}/api/v1${path}`, init));
      const setCookie = response.headers.get("set-cookie");
      if (setCookie) {
        const [pair] = setCookie.split(";");
        client.cookie = pair?.endsWith("=") ? undefined : pair;
      }
      const text = await response.text();
      return { status: response.status, body: text ? (JSON.parse(text) as unknown) : null, headers: response.headers };
    },
  };
  return client;
}
